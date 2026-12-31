/*
   Larva Vibe - proof of concept, Apache-2.0. Bouwt op de Larva-klassen van het Frank!Framework (Apache-2.0).
*/
package org.frankframework.larva.api;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.context.ApplicationContext;

import org.frankframework.larva.LarvaConfig;
import org.frankframework.larva.LarvaLogLevel;
import org.frankframework.larva.Scenario;
import org.frankframework.larva.ScenarioRunner;
import org.frankframework.larva.TestRunStatus;
import org.frankframework.larva.output.LarvaWriter;

/**
 * Plant runs in en houdt de laatste {@value #MAX_RUNS} in het geheugen.
 * Runs lopen na elkaar op één achtergrondthread: Larva-scenario's delen vaak resources (adapters, bestanden, queues).
 */
final class RunManager {
	static final int MAX_RUNS = 25;
	static final RunManager INSTANCE = new RunManager();
	private static final Logger LOG = LogManager.getLogger(RunManager.class);

	private final AtomicInteger sequence = new AtomicInteger();
	private final Map<String, LarvaRun> runs = new LinkedHashMap<>();
	private final ExecutorService executor = Executors.newSingleThreadExecutor(r -> {
		Thread t = new Thread(r, "larva-vibe-runner");
		t.setDaemon(true);
		return t;
	});

	private RunManager() {
	}

	synchronized List<LarvaRun> list() {
		List<LarvaRun> list = new ArrayList<>(runs.values());
		java.util.Collections.reverse(list);
		return list;
	}

	synchronized LarvaRun get(String id) {
		LarvaRun run = runs.get(id);
		if (run == null) {
			throw new ApiException(404, "Unknown run [" + id + "] (only the last " + MAX_RUNS + " runs are kept, in memory)");
		}
		return run;
	}

	@SuppressWarnings("unchecked")
	LarvaRun submit(ApplicationContext ctx, Map<String, Object> body) {
		String root = (String) body.get("root");
		Collection<String> selection = body.get("scenarios") instanceof Collection<?> c ? (Collection<String>) c : List.of();
		LarvaLogLevel logLevel = LarvaLogLevel.parse(String.valueOf(body.getOrDefault("logLevel", LarvaLogLevel.WRONG_PIPELINE_MESSAGES_PREPARED_FOR_DIFF.getName())), LarvaLogLevel.WRONG_PIPELINE_MESSAGES_PREPARED_FOR_DIFF);
		long timeout = body.get("timeoutMs") instanceof Number n ? n.longValue() : new LarvaConfig().getTimeout();
		boolean multiThreaded = Boolean.TRUE.equals(body.get("multiThreaded"));
		String label = body.get("label") instanceof String s ? s : null;
		if (timeout < 100 || timeout > 600_000) {
			throw new ApiException(400, "timeoutMs must be between 100 and 600000");
		}

		ScenarioCatalog.Loaded loaded = ScenarioCatalog.load(ctx, root, new LarvaConfig());
		Map<String, Scenario> all = loaded.scenariosById();
		Set<Scenario> selected = new LinkedHashSet<>();
		if (selection.isEmpty()) {
			selected.addAll(all.values());
		}
		for (String sel : selection) {
			String key = sel.endsWith("/") ? sel.substring(0, sel.length() - 1) : sel;
			if (all.containsKey(key)) {
				selected.add(all.get(key));
			} else {
				List<Scenario> inFolder = all.entrySet().stream().filter(e -> key.isEmpty() || e.getKey().startsWith(key + "/")).map(Map.Entry::getValue).toList();
				if (inFolder.isEmpty()) {
					throw new ApiException(400, "No scenario or folder [" + sel + "] in root [" + loaded.rootName() + "]");
				}
				selected.addAll(inFolder);
			}
		}
		if (selected.isEmpty()) {
			throw new ApiException(400, "No scenarios to run");
		}

		Map<String, Object> options = new LinkedHashMap<>();
		options.put("logLevel", logLevel.getName());
		options.put("timeoutMs", timeout);
		options.put("multiThreaded", multiThreaded);
		options.put("selection", List.copyOf(selection));

		String id = "run-" + sequence.incrementAndGet() + "-" + Long.toString(System.currentTimeMillis(), 36);
		LarvaRun run = new LarvaRun(id, loaded.rootName(), loaded.rootDirectory(), options, label, new ArrayList<>(selected));
		synchronized (this) {
			runs.put(id, run);
			while (runs.size() > MAX_RUNS) {
				String oldest = runs.keySet().iterator().next();
				if (!runs.get(oldest).isFinished()) {
					break;
				}
				runs.remove(oldest);
			}
		}
		executor.submit(() -> execute(ctx, run, logLevel, timeout, multiThreaded));
		return run;
	}

	private void execute(ApplicationContext ctx, LarvaRun run, LarvaLogLevel logLevel, long timeout, boolean multiThreaded) {
		run.markRunning();
		try {
			LarvaConfig config = new LarvaConfig();
			config.setLogLevel(logLevel);
			config.setTimeout(timeout);
			config.setMultiThreaded(multiThreaded);
			config.setAutoSaveDiffs(false); // De API wijzigt nooit scenariobestanden.
			config.setEnableSaving(false);
			LarvaWriter writer = run.attach(config);
			ScenarioCatalog.Loaded loaded = ScenarioCatalog.load(ctx, run.root, config);
			loaded.tool().setWriter(writer);
			TestRunStatus status = loaded.status();
			Map<String, Scenario> all = loaded.scenariosById();
			List<Scenario> toRun = run.scenarioIds.stream().map(all::get).filter(java.util.Objects::nonNull).toList();
			if (toRun.size() != run.scenarioIds.size()) {
				run.addMessage("WARNING", "Some scenarios disappeared between submitting and starting the run");
			}
			status.getScenariosToRun(loaded.rootDirectory()); // vult Larva's administratie (totalen)

			run.startTestSuiteExecution(status);
			ScenarioRunner runner = loaded.tool().createScenarioRunner(run, status);
			if (toRun.size() == 1) {
				runner.setMultipleThreads(false);
			}
			long start = System.currentTimeMillis();
			runner.runScenarios(toRun, loaded.rootDirectory());
			loaded.tool().flushOutput();
			run.endTestSuiteExecution(status);
			writer.flush();
			loaded.tool().getMessages().forEach(m -> run.addMessage(m.getLogLevel().name(), m.getMessage()));
			LOG.info("Larva Vibe run [{}] finished in {} ms", run.id, System.currentTimeMillis() - start);
			run.markDone(null);
		} catch (Throwable t) {
			LOG.warn("Larva Vibe run [{}] failed", run.id, t);
			run.addMessage("ERROR", t.getClass().getSimpleName() + ": " + t.getMessage());
			run.markDone(t.getMessage() == null ? t.getClass().getSimpleName() : t.getMessage());
		}
	}
}
