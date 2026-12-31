/*
   Larva Vibe - proof of concept, Apache-2.0. Bouwt op de Larva-klassen van het Frank!Framework (Apache-2.0).
*/
package org.frankframework.larva.api;

import java.io.StringWriter;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.frankframework.larva.LarvaConfig;
import org.frankframework.larva.LarvaTool;
import org.frankframework.larva.Scenario;
import org.frankframework.larva.Step;
import org.frankframework.larva.TestRunStatus;
import org.frankframework.larva.output.LarvaWriter;
import org.frankframework.larva.output.PlainTextScenarioOutputRenderer;
import org.frankframework.larva.output.TestExecutionObserver;

/**
 * Eén run: de opties, de voortgang en de resultaten per scenario en stap.
 * Implementeert Larva's {@link TestExecutionObserver}; daarmee luisteren we mee met Larva's eigen ScenarioRunner.
 * De ruwe tekstuitvoer komt van Larva's eigen {@link PlainTextScenarioOutputRenderer}.
 * Alle mutaties en snapshots lopen via {@code synchronized} (Larva kan scenario's parallel draaien).
 */
class LarvaRun implements TestExecutionObserver {
	static final int MAX_RAW_CHARS = 2_000_000;

	final String id;
	final String root;
	final String rootDirectory;
	final Map<String, Object> options;
	final String label;
	final List<String> scenarioIds;
	final Instant createdAt = Instant.now();
	final StringWriter raw = new StringWriter();

	private String status = "QUEUED";
	private String error;
	private Instant startedAt;
	private Instant finishedAt;
	private long version;
	private final Map<String, ScenarioResult> scenarios = new LinkedHashMap<>();
	private final List<Map<String, Object>> messages = new ArrayList<>();
	private PlainTextScenarioOutputRenderer rawRenderer;
	private LarvaConfig config;

	LarvaRun(String id, String root, String rootDirectory, Map<String, Object> options, String label, List<Scenario> selected) {
		this.id = id;
		this.root = root;
		this.rootDirectory = rootDirectory;
		this.options = options;
		this.label = label;
		this.scenarioIds = selected.stream().map(Scenario::getName).toList();
		for (Scenario s : selected) {
			scenarios.put(s.getName(), new ScenarioResult(s.getName(), s.getDescription()));
		}
	}

	static final class ScenarioResult {
		final String id;
		final String description;
		String status = "PENDING";
		String message;
		Long startedAt;
		Long durationMs;
		final List<String> warnings = new ArrayList<>();
		final Map<Integer, Map<String, Object>> steps = new LinkedHashMap<>();

		ScenarioResult(String id, String description) {
			this.id = id;
			this.description = description;
		}
	}

	LarvaWriter attach(LarvaConfig config) {
		this.config = config;
		LarvaWriter writer = new LarvaWriter(config, raw) {
			@Override
			public void writeOutputMessage(org.frankframework.larva.LarvaLogLevel level, String message) {
				if (raw.getBuffer().length() < MAX_RAW_CHARS) {
					super.writeOutputMessage(level, message);
				}
			}

			@Override
			public void writeLogMessage(org.frankframework.larva.LarvaLogLevel level, String message) {
				if (raw.getBuffer().length() < MAX_RAW_CHARS) {
					super.writeLogMessage(level, message);
				}
			}
		};
		rawRenderer = new PlainTextScenarioOutputRenderer(writer);
		return writer;
	}

	synchronized void markRunning() {
		status = "RUNNING";
		startedAt = Instant.now();
		version++;
	}

	synchronized void markDone(String error) {
		this.error = error;
		status = error == null ? "DONE" : "ERROR";
		finishedAt = Instant.now();
		for (ScenarioResult r : scenarios.values()) {
			if ("RUNNING".equals(r.status)) {
				r.status = "FAILED";
				r.message = "Run ended before the scenario finished";
			}
		}
		version++;
	}

	synchronized boolean isFinished() {
		return "DONE".equals(status) || "ERROR".equals(status);
	}

	synchronized long version() {
		return version;
	}

	synchronized void addMessage(String level, String message) {
		messages.add(Map.of("level", level, "message", ScenarioCatalog.cap(message)));
		version++;
	}

	// ---- TestExecutionObserver -------------------------------------------------------------------------------

	@Override
	public void startTestSuiteExecution(TestRunStatus testRunStatus) {
		rawRenderer.startTestSuiteExecution(testRunStatus);
	}

	@Override
	public void endTestSuiteExecution(TestRunStatus testRunStatus) {
		rawRenderer.endTestSuiteExecution(testRunStatus);
	}

	@Override
	public void executionOverview(TestRunStatus testRunStatus, long executionTime) {
		rawRenderer.executionOverview(testRunStatus, executionTime);
	}

	@Override
	public synchronized void startScenario(TestRunStatus testRunStatus, Scenario scenario) {
		ScenarioResult r = result(scenario);
		r.status = "RUNNING";
		r.startedAt = System.currentTimeMillis();
		// Alle stappen vooraf tonen; stappen na een fout blijven SKIPPED.
		try {
			Path rootPath = Path.of(rootDirectory).toAbsolutePath().normalize();
			for (Step step : scenario.getSteps(config)) {
				Map<String, Object> info = ScenarioCatalog.stepInfo(rootPath, step);
				info.remove("content");
				info.put("status", "SKIPPED");
				r.steps.put(step.getIndex(), info);
			}
		} catch (RuntimeException e) {
			r.warnings.add(e.getMessage());
		}
		version++;
		rawRenderer.startScenario(testRunStatus, scenario);
	}

	@Override
	public synchronized void finishScenario(TestRunStatus testRunStatus, Scenario scenario, int scenarioResult, String scenarioResultMessage) {
		ScenarioResult r = result(scenario);
		r.status = status(scenarioResult);
		r.message = scenarioResultMessage;
		r.durationMs = r.startedAt == null ? 0 : System.currentTimeMillis() - r.startedAt;
		scenario.getMessages().forEach(m -> r.warnings.add(m.getLogLevel() + ": " + m.getMessage()));
		version++;
		rawRenderer.finishScenario(testRunStatus, scenario, scenarioResult, scenarioResultMessage);
	}

	@Override
	public synchronized void startStep(TestRunStatus testRunStatus, Scenario scenario, Step step) {
		Map<String, Object> s = step(scenario, step);
		s.put("status", "RUNNING");
		s.put("startedAt", System.currentTimeMillis());
		version++;
		rawRenderer.startStep(testRunStatus, scenario, step);
	}

	@Override
	public synchronized void finishStep(TestRunStatus testRunStatus, Scenario scenario, Step step, int stepResult, String stepResultMessage) {
		Map<String, Object> s = step(scenario, step);
		s.put("status", status(stepResult));
		s.put("message", stepResultMessage);
		Object started = s.remove("startedAt");
		if (started instanceof Long l) {
			s.put("durationMs", System.currentTimeMillis() - l);
		}
		version++;
		rawRenderer.finishStep(testRunStatus, scenario, step, stepResult, stepResultMessage);
	}

	@Override
	public synchronized void stepMessage(Scenario scenario, Step step, String description, String stepMessage) {
		if (step != null) {
			messagesOf(step(scenario, step)).add(Map.of("description", nz(description), "content", nz(ScenarioCatalog.cap(stepMessage))));
			version++;
		}
		rawRenderer.stepMessage(scenario, step, description, stepMessage);
	}

	@Override
	public synchronized void stepMessageSuccess(Scenario scenario, Step step, String description, String actual, String actualPrepared) {
		Map<String, Object> s = step(scenario, step);
		s.put("actual", ScenarioCatalog.cap(actual));
		s.put("actualPrepared", ScenarioCatalog.cap(actualPrepared));
		s.put("compared", true);
		version++;
		rawRenderer.stepMessageSuccess(scenario, step, description, actual, actualPrepared);
	}

	@Override
	public synchronized void stepMessageFailed(Scenario scenario, Step step, String description, String expected, String expectedPrepared, String actual, String actualPrepared) {
		Map<String, Object> s = step(scenario, step);
		s.put("diffMessage", description);
		s.put("expected", ScenarioCatalog.cap(expected));
		s.put("expectedPrepared", ScenarioCatalog.cap(expectedPrepared));
		s.put("actual", ScenarioCatalog.cap(actual));
		s.put("actualPrepared", ScenarioCatalog.cap(actualPrepared));
		s.put("compared", true);
		version++;
		rawRenderer.stepMessageFailed(scenario, step, description, expected, expectedPrepared, actual, actualPrepared);
	}

	@Override
	public synchronized void messageError(String description, String messageError) {
		messages.add(Map.of("level", "ERROR", "message", nz(description) + (messageError == null ? "" : "\n" + ScenarioCatalog.cap(messageError))));
		version++;
		rawRenderer.messageError(description, messageError);
	}

	// ---- helpers ---------------------------------------------------------------------------------------------

	private ScenarioResult result(Scenario scenario) {
		return scenarios.computeIfAbsent(scenario.getName(), k -> new ScenarioResult(k, scenario.getDescription()));
	}

	/** Stap 0 / null = "na afloop": Larva meldt achtergebleven berichten zonder stap. */
	private Map<String, Object> step(Scenario scenario, Step step) {
		ScenarioResult r = result(scenario);
		int index = step == null ? Integer.MAX_VALUE : step.getIndex();
		return r.steps.computeIfAbsent(index, i -> {
			Map<String, Object> m = new LinkedHashMap<>();
			m.put("index", step == null ? null : i);
			m.put("target", step == null ? "cleanup" : step.getActionTarget());
			m.put("action", step == null ? "check" : step.getAction().toLowerCase());
			m.put("status", "SKIPPED");
			return m;
		});
	}

	@SuppressWarnings("unchecked")
	private static List<Map<String, Object>> messagesOf(Map<String, Object> step) {
		return (List<Map<String, Object>>) step.computeIfAbsent("messages", k -> new ArrayList<Map<String, Object>>());
	}

	private static String status(int larvaResult) {
		return switch (larvaResult) {
			case LarvaTool.RESULT_OK -> "OK";
			case LarvaTool.RESULT_AUTOSAVED -> "AUTOSAVED";
			default -> "FAILED";
		};
	}

	private static String nz(String s) {
		return s == null ? "" : s;
	}

	// ---- JSON-snapshots --------------------------------------------------------------------------------------

	synchronized Map<String, Object> summary() {
		Map<String, Object> m = new LinkedHashMap<>();
		m.put("id", id);
		m.put("label", label);
		m.put("root", root);
		m.put("status", status);
		m.put("error", error);
		m.put("options", options);
		m.put("createdAt", createdAt.toString());
		m.put("startedAt", startedAt == null ? null : startedAt.toString());
		m.put("finishedAt", finishedAt == null ? null : finishedAt.toString());
		Instant end = finishedAt != null ? finishedAt : Instant.now();
		m.put("durationMs", startedAt == null ? null : end.toEpochMilli() - startedAt.toEpochMilli());
		int ok = 0;
		int failed = 0;
		int autosaved = 0;
		String current = null;
		List<String> failedIds = new ArrayList<>();
		for (ScenarioResult r : scenarios.values()) {
			switch (r.status) {
				case "OK" -> ok++;
				case "AUTOSAVED" -> autosaved++;
				case "FAILED" -> {
					failed++;
					failedIds.add(r.id);
				}
				case "RUNNING" -> current = r.id;
				default -> { /* pending */ }
			}
		}
		Map<String, Object> counts = new LinkedHashMap<>();
		counts.put("total", scenarios.size());
		counts.put("passed", ok);
		counts.put("failed", failed);
		counts.put("autosaved", autosaved);
		counts.put("done", ok + failed + autosaved);
		m.put("counts", counts);
		m.put("currentScenario", current);
		m.put("failedScenarios", failedIds);
		m.put("version", version);
		return m;
	}

	synchronized Map<String, Object> full() {
		Map<String, Object> m = summary();
		List<Map<String, Object>> list = new ArrayList<>();
		for (ScenarioResult r : scenarios.values()) {
			Map<String, Object> s = new LinkedHashMap<>();
			s.put("id", r.id);
			s.put("description", r.description);
			s.put("status", r.status);
			s.put("message", r.message);
			s.put("durationMs", r.durationMs);
			s.put("warnings", List.copyOf(r.warnings));
			List<Map<String, Object>> steps = new ArrayList<>();
			for (Map<String, Object> step : r.steps.values()) {
				Map<String, Object> copy = new LinkedHashMap<>(step);
				copy.remove("startedAt");
				if (copy.get("messages") instanceof List<?> l) {
					copy.put("messages", List.copyOf(l));
				}
				steps.add(copy);
			}
			s.put("steps", steps);
			list.add(s);
		}
		m.put("scenarios", list);
		m.put("messages", List.copyOf(messages));
		return m;
	}
}
