/*
   Larva Vibe - proof of concept, Apache-2.0. Bouwt op de Larva-klassen van het Frank!Framework (Apache-2.0).
*/
package org.frankframework.larva.api;

import java.io.File;
import java.io.IOException;
import java.nio.charset.MalformedInputException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.regex.Pattern;

import org.springframework.context.ApplicationContext;

import org.frankframework.larva.LarvaConfig;
import org.frankframework.larva.LarvaTool;
import org.frankframework.larva.Scenario;
import org.frankframework.larva.Step;
import org.frankframework.larva.TestRunStatus;
import org.frankframework.util.AppConstants;

/**
 * Leest scenario roots en scenario's met Larva's eigen {@link TestRunStatus} en ScenarioLoader,
 * en zet ze om naar eenvoudige JSON-structuren. Alleen lezen; waarden die op geheimen lijken worden gemaskeerd.
 */
final class ScenarioCatalog {
	static final int MAX_FILE_CHARS = 200_000;
	private static final Pattern SENSITIVE = Pattern.compile("(?i).*(password|passwd|secret|token|credential|apikey|api[._-]key|privatekey|authalias|clientsecret).*");

	private ScenarioCatalog() {
	}

	/** Een geladen root: Larva-tool + status met alle scenario's. */
	record Loaded(LarvaTool tool, TestRunStatus status, String rootName, String rootDirectory) {
		Map<String, Scenario> scenariosById() {
			Map<String, Scenario> result = new LinkedHashMap<>();
			status.getAllScenarios().values().stream()
					.sorted(Comparator.comparing(Scenario::getName))
					.forEach(s -> result.put(s.getName(), s));
			return result;
		}
	}

	static List<Map<String, Object>> roots(ApplicationContext ctx) {
		LarvaConfig config = new LarvaConfig();
		LarvaTool tool = new LarvaTool(ctx, config);
		TestRunStatus status = tool.createTestRunStatus();
		String active = status.initScenarioDirectories();
		String defaultName = AppConstants.getInstance().getProperty("scenariosroot.default");
		List<Map<String, Object>> result = new ArrayList<>();
		for (Map.Entry<String, String> e : status.getScenarioDirectories().entrySet()) {
			boolean missing = e.getKey().startsWith("X ");
			Map<String, Object> root = new LinkedHashMap<>();
			root.put("name", missing ? e.getKey().substring(2) : e.getKey());
			root.put("directory", e.getValue());
			root.put("exists", !missing);
			root.put("default", e.getValue().equals(active) || e.getKey().equals(defaultName));
			result.add(root);
		}
		return result;
	}

	static Loaded load(ApplicationContext ctx, String rootName, LarvaConfig config) {
		LarvaTool tool = new LarvaTool(ctx, config);
		TestRunStatus status = tool.createTestRunStatus();
		String active = status.initScenarioDirectories();
		SortedMap<String, String> dirs = status.getScenarioDirectories();
		String name = null;
		if (rootName != null && !rootName.isBlank()) {
			String dir = dirs.get(rootName);
			if (dir == null) {
				throw new ApiException(404, "Unknown scenario root [" + rootName + "]");
			}
			config.setActiveScenariosDirectory(dir);
			active = dir;
			name = rootName;
		} else {
			for (Map.Entry<String, String> e : dirs.entrySet()) {
				if (e.getValue().equals(active)) {
					name = e.getKey();
				}
			}
		}
		if (active == null) {
			throw new ApiException(404, "No scenario roots configured (scenariosroot1.directory)");
		}
		status.readScenarioFiles(tool.getScenarioLoader());
		return new Loaded(tool, status, name, active);
	}

	/** Boom met mappen en scenario's, gesorteerd: mappen eerst. */
	static Map<String, Object> tree(Loaded loaded) {
		Map<String, Object> rootNode = folder("", "");
		for (Scenario s : loaded.scenariosById().values()) {
			String[] parts = s.getName().split("/");
			Map<String, Object> current = rootNode;
			StringBuilder path = new StringBuilder();
			for (int i = 0; i < parts.length - 1; i++) {
				path.append(path.isEmpty() ? "" : "/").append(parts[i]);
				current = childFolder(current, parts[i], path.toString());
			}
			children(current).add(scenarioSummary(s, parts[parts.length - 1]));
		}
		count(rootNode);
		sort(rootNode);
		return rootNode;
	}

	private static Map<String, Object> folder(String name, String path) {
		Map<String, Object> f = new LinkedHashMap<>();
		f.put("type", "folder");
		f.put("name", name);
		f.put("path", path);
		f.put("scenarioCount", 0);
		f.put("children", new ArrayList<Map<String, Object>>());
		return f;
	}

	@SuppressWarnings("unchecked")
	private static List<Map<String, Object>> children(Map<String, Object> node) {
		return (List<Map<String, Object>>) node.get("children");
	}

	private static Map<String, Object> childFolder(Map<String, Object> parent, String name, String path) {
		for (Map<String, Object> c : children(parent)) {
			if ("folder".equals(c.get("type")) && name.equals(c.get("name"))) {
				return c;
			}
		}
		Map<String, Object> f = folder(name, path);
		children(parent).add(f);
		return f;
	}

	private static int count(Map<String, Object> node) {
		int total = 0;
		for (Map<String, Object> c : children(node)) {
			total += "folder".equals(c.get("type")) ? count(c) : 1;
		}
		node.put("scenarioCount", total);
		return total;
	}

	private static void sort(Map<String, Object> node) {
		children(node).sort(Comparator.<Map<String, Object>, Boolean>comparing(c -> !"folder".equals(c.get("type")))
				.thenComparing(c -> String.valueOf(c.get("name")), String.CASE_INSENSITIVE_ORDER));
		children(node).stream().filter(c -> "folder".equals(c.get("type"))).forEach(ScenarioCatalog::sort);
	}

	static Map<String, Object> scenarioSummary(Scenario s, String shortName) {
		Map<String, Object> m = new LinkedHashMap<>();
		m.put("type", "scenario");
		m.put("id", s.getName());
		m.put("name", shortName);
		m.put("description", s.getDescription());
		m.put("warnings", s.getMessages().stream().map(msg -> msg.getMessage()).toList());
		return m;
	}

	static Map<String, Object> detail(Loaded loaded, String id, LarvaConfig config) {
		Scenario s = loaded.scenariosById().get(id);
		if (s == null) {
			throw new ApiException(404, "Unknown scenario [" + id + "]");
		}
		Path root = Path.of(loaded.rootDirectory()).toAbsolutePath().normalize();
		Properties props = s.getProperties();
		Map<String, Object> m = scenarioSummary(s, s.getName().substring(s.getName().lastIndexOf('/') + 1));
		m.put("file", relative(root, s.getScenarioFile().toPath()));

		List<Map<String, Object>> steps = new ArrayList<>();
		try {
			for (Step step : s.getSteps(config)) {
				steps.add(stepInfo(root, step));
			}
		} catch (RuntimeException e) {
			m.put("stepError", e.getMessage());
		}
		m.put("steps", steps);

		List<Map<String, Object>> actions = new ArrayList<>();
		for (String action : s.getScenarioActionNames().stream().sorted().toList()) {
			Map<String, Object> a = new LinkedHashMap<>();
			a.put("name", action);
			a.put("className", s.getScenarioActionClassName(action));
			Map<String, String> settings = new TreeMap<>();
			for (String key : props.stringPropertyNames()) {
				if (key.startsWith(action + ".") && !key.endsWith(".className") && !key.endsWith(Scenario.ABSOLUTE_PATH_PROPERTY_SUFFIX)) {
					settings.put(key.substring(action.length() + 1), mask(key, props.getProperty(key)));
				}
			}
			a.put("settings", settings);
			actions.add(a);
		}
		m.put("actions", actions);

		List<Map<String, String>> ignores = new ArrayList<>();
		for (String key : new TreeMap<>(toMap(props)).keySet()) {
			String first = key.split(Pattern.quote("."))[0].replaceAll("\\d+$", "");
			if (LarvaTool.findAttributesForIgnore(first) != null) {
				ignores.add(Map.of("type", first, "key", key, "value", mask(key, props.getProperty(key))));
			}
		}
		m.put("ignores", ignores);

		Map<String, String> other = new TreeMap<>();
		for (String key : props.stringPropertyNames()) {
			boolean known = Step.isValidStep(key) || key.startsWith("step") || key.endsWith(Scenario.ABSOLUTE_PATH_PROPERTY_SUFFIX)
					|| s.getScenarioActionNames().stream().anyMatch(a -> key.startsWith(a + "."))
					|| ignores.stream().anyMatch(i -> i.get("key").equals(key));
			if (!known && key.startsWith("scenario.")) {
				other.put(key, mask(key, props.getProperty(key)));
			}
		}
		m.put("scenarioProperties", other);
		return m;
	}

	private static Map<String, String> toMap(Properties p) {
		Map<String, String> m = new TreeMap<>();
		p.stringPropertyNames().forEach(k -> m.put(k, p.getProperty(k)));
		return m;
	}

	static Map<String, Object> stepInfo(Path root, Step step) {
		Map<String, Object> m = new LinkedHashMap<>();
		m.put("index", step.getIndex());
		m.put("key", step.getBaseKey());
		m.put("target", step.getActionTarget());
		m.put("action", step.getAction().toLowerCase());
		m.put("direction", step.isWrite() ? "write" : "read");
		m.put("inline", step.isInline());
		m.put("ignore", step.isIgnore());
		m.put("value", step.isInline() ? mask(step.getBaseKey(), step.getValue()) : step.getValue());
		String dataFile = step.getStepDataFile();
		if (dataFile != null) {
			Path p = Path.of(dataFile).toAbsolutePath().normalize();
			m.put("file", relative(root, p));
			m.put("content", readCapped(root, p));
		} else if (step.isInline()) {
			m.put("content", mask(step.getBaseKey(), step.getValue()));
		}
		Map<String, String> params = new TreeMap<>();
		Properties sub = step.getStepParameters();
		for (String k : sub.stringPropertyNames()) {
			if (!k.endsWith("absolutepath")) {
				params.put(k, mask(k, sub.getProperty(k)));
			}
		}
		m.put("parameters", params);
		return m;
	}

	static String relative(Path root, Path p) {
		Path abs = p.toAbsolutePath().normalize();
		return abs.startsWith(root) ? root.relativize(abs).toString().replace(File.separatorChar, '/') : abs.toString();
	}

	/** Leest een bestand, maar alleen binnen de scenario root (geen willekeurige paden via de API). */
	static String readCapped(Path root, Path p) {
		if (!p.startsWith(root) || !Files.isRegularFile(p)) {
			return null;
		}
		try {
			String content;
			try {
				content = Files.readString(p, StandardCharsets.UTF_8);
			} catch (MalformedInputException e) {
				content = Files.readString(p, StandardCharsets.ISO_8859_1);
			}
			return cap(content);
		} catch (IOException e) {
			return null;
		}
	}

	static String cap(String s) {
		if (s == null || s.length() <= MAX_FILE_CHARS) {
			return s;
		}
		return s.substring(0, MAX_FILE_CHARS) + "\n… (truncated by Larva Vibe, " + s.length() + " characters in total)";
	}

	static String mask(String key, String value) {
		if (value == null) {
			return null;
		}
		return SENSITIVE.matcher(key).matches() ? "******" : value;
	}
}
