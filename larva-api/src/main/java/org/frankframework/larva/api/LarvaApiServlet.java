/*
   Larva Vibe - proof of concept, Apache-2.0. Bouwt op de Larva-klassen van het Frank!Framework (Apache-2.0).
*/
package org.frankframework.larva.api;

import java.io.IOException;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.context.ApplicationContext;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;

import org.frankframework.http.AbstractHttpServlet;
import org.frankframework.larva.LarvaConfig;
import org.frankframework.larva.LarvaLogLevel;
import org.frankframework.larva.LarvaTool;
import org.frankframework.lifecycle.IbisInitializer;
import org.frankframework.util.AppConstants;

/**
 * JSON REST-API voor Larva, naast de bestaande LarvaServlet. Wordt net als LarvaServlet als {@link IbisInitializer}
 * door de component-scan van het framework gevonden (package {@code org.frankframework}) en door de ServletManager
 * geregistreerd, met dezelfde rol (IbisTester) en een eigen {@code servlet.LarvaApiServlet.authenticator}.
 *
 * <pre>
 * GET  /iaf/larva-api/info
 * GET  /iaf/larva-api/roots
 * GET  /iaf/larva-api/scenarios?root=NAME
 * GET  /iaf/larva-api/scenario?root=NAME&amp;id=FOLDER/NAME
 * GET  /iaf/larva-api/runs
 * POST /iaf/larva-api/runs                 {root, scenarios[], logLevel, timeoutMs, multiThreaded, label}
 * GET  /iaf/larva-api/runs/{id}
 * GET  /iaf/larva-api/runs/{id}/output     ruwe tekstuitvoer van Larva
 * GET  /iaf/larva-api/runs/{id}/events     Server-Sent Events met voortgang
 * </pre>
 */
@IbisInitializer
public class LarvaApiServlet extends AbstractHttpServlet {
	private static final long serialVersionUID = 1L;
	private static final String SERVLET_PATH = "/iaf/larva-api/";
	private final transient Logger log = LogManager.getLogger(LarvaApiServlet.class);
	private final transient ObjectMapper mapper = new ObjectMapper().disable(SerializationFeature.FAIL_ON_EMPTY_BEANS);

	private ApplicationContext ctx() {
		return LarvaTool.createInstance(getServletContext()).getApplicationContext();
	}

	/**
	 * Extra controle bovenop de servlet-registratie: in 10.3.0 laat de YML-authenticator (net als bij de klassieke
	 * LarvaServlet) ook gebruikers zonder IbisTester door. De API vraagt de rol daarom zelf nog eens na.
	 * Uit te zetten met {@code larva.api.enforceTesterRole=false}.
	 */
	@Override
	protected void service(HttpServletRequest req, HttpServletResponse resp) throws jakarta.servlet.ServletException, IOException {
		boolean enforce = AppConstants.getInstance().getBoolean("larva.api.enforceTesterRole", true);
		if (enforce && !req.isUserInRole("IbisTester")) {
			error(resp, 403, "Larva needs a user with the IbisTester role");
			return;
		}
		super.service(req, resp);
	}

	@Override
	protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
		String path = path(req);
		try {
			if (path.equals("info")) {
				json(resp, 200, info());
			} else if (path.equals("roots")) {
				json(resp, 200, ScenarioCatalog.roots(ctx()));
			} else if (path.equals("scenarios")) {
				ScenarioCatalog.Loaded loaded = ScenarioCatalog.load(ctx(), req.getParameter("root"), new LarvaConfig());
				Map<String, Object> body = new LinkedHashMap<>();
				body.put("root", loaded.rootName());
				body.put("directory", loaded.rootDirectory());
				body.put("tree", ScenarioCatalog.tree(loaded));
				body.put("messages", loaded.tool().getMessagesAtLevel(LarvaLogLevel.WARNING).stream().map(m -> m.getMessage()).toList());
				json(resp, 200, body);
			} else if (path.equals("scenario")) {
				String id = required(req, "id");
				LarvaConfig config = new LarvaConfig();
				ScenarioCatalog.Loaded loaded = ScenarioCatalog.load(ctx(), req.getParameter("root"), config);
				json(resp, 200, ScenarioCatalog.detail(loaded, id, config));
			} else if (path.equals("runs")) {
				json(resp, 200, RunManager.INSTANCE.list().stream().map(LarvaRun::summary).toList());
			} else if (path.startsWith("runs/")) {
				String[] parts = path.split("/");
				LarvaRun run = RunManager.INSTANCE.get(parts[1]);
				if (parts.length == 2) {
					json(resp, 200, run.full());
				} else if (parts.length == 3 && parts[2].equals("output")) {
					resp.setContentType("text/plain;charset=UTF-8");
					resp.getWriter().write(run.raw.toString());
				} else if (parts.length == 3 && parts[2].equals("events")) {
					events(run, resp);
				} else {
					throw new ApiException(404, "Not found: " + path);
				}
			} else {
				throw new ApiException(404, "Not found: " + path);
			}
		} catch (ApiException e) {
			error(resp, e.getStatus(), e.getMessage());
		} catch (RuntimeException e) {
			log.warn("Larva API error on GET {}", path, e);
			error(resp, 500, e.getClass().getSimpleName() + ": " + e.getMessage());
		}
	}

	@Override
	@SuppressWarnings("unchecked")
	protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
		String path = path(req);
		try {
			if (!path.equals("runs")) {
				throw new ApiException(404, "Not found: " + path);
			}
			Map<String, Object> body;
			try {
				byte[] bytes = req.getInputStream().readAllBytes();
				body = bytes.length == 0 ? Map.of() : mapper.readValue(bytes, Map.class);
			} catch (IOException e) {
				throw new ApiException(400, "Request body must be JSON: " + e.getMessage());
			}
			LarvaRun run = RunManager.INSTANCE.submit(ctx(), body);
			resp.setHeader("Location", req.getContextPath() + SERVLET_PATH + "runs/" + run.id);
			json(resp, 202, run.summary());
		} catch (ApiException e) {
			error(resp, e.getStatus(), e.getMessage());
		} catch (RuntimeException e) {
			log.warn("Larva API error on POST {}", path, e);
			error(resp, 500, e.getClass().getSimpleName() + ": " + e.getMessage());
		}
	}

	private Map<String, Object> info() {
		Map<String, Object> m = new LinkedHashMap<>();
		AppConstants constants = AppConstants.getInstance();
		m.put("api", "larva-vibe");
		m.put("apiVersion", "0.1.0");
		m.put("frameworkVersion", constants.getProperty("application.version"));
		m.put("instanceName", constants.getProperty("instance.name"));
		m.put("defaultTimeoutMs", new LarvaConfig().getTimeout());
		m.put("defaultLogLevel", LarvaLogLevel.WRONG_PIPELINE_MESSAGES_PREPARED_FOR_DIFF.getName());
		m.put("logLevels", List.of(LarvaLogLevel.values()).stream().map(LarvaLogLevel::getName).toList());
		m.put("maxRunsKept", RunManager.MAX_RUNS);
		return m;
	}

	/** Eenvoudige SSE: stuurt bij elke wijziging een samenvatting, en sluit af met 'done'. */
	private void events(LarvaRun run, HttpServletResponse resp) throws IOException {
		resp.setContentType("text/event-stream;charset=UTF-8");
		resp.setHeader("Cache-Control", "no-cache");
		resp.setHeader("X-Accel-Buffering", "no");
		PrintWriter out = resp.getWriter();
		long last = -1;
		long deadline = System.currentTimeMillis() + 30 * 60_000L;
		while (System.currentTimeMillis() < deadline) {
			long v = run.version();
			if (v != last) {
				last = v;
				out.write("event: progress\ndata: " + mapper.writeValueAsString(run.summary()) + "\n\n");
				out.flush();
				if (out.checkError()) {
					return;
				}
			}
			if (run.isFinished()) {
				out.write("event: done\ndata: " + mapper.writeValueAsString(run.summary()) + "\n\n");
				out.flush();
				return;
			}
			try {
				Thread.sleep(300);
			} catch (InterruptedException e) {
				Thread.currentThread().interrupt();
				return;
			}
		}
	}

	private static String path(HttpServletRequest req) {
		String p = req.getPathInfo() == null ? "" : req.getPathInfo();
		while (p.startsWith("/")) {
			p = p.substring(1);
		}
		while (p.endsWith("/")) {
			p = p.substring(0, p.length() - 1);
		}
		return p;
	}

	private static String required(HttpServletRequest req, String name) {
		String v = req.getParameter(name);
		if (v == null || v.isBlank()) {
			throw new ApiException(400, "Missing query parameter [" + name + "]");
		}
		return v;
	}

	private void json(HttpServletResponse resp, int status, Object body) throws IOException {
		resp.setStatus(status);
		resp.setContentType("application/json");
		resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
		resp.setHeader("Cache-Control", "no-store");
		mapper.writeValue(resp.getOutputStream(), body);
	}

	private void error(HttpServletResponse resp, int status, String message) throws IOException {
		Map<String, Object> m = new LinkedHashMap<>();
		m.put("status", status);
		m.put("error", message);
		json(resp, status, m);
	}

	@Override
	public String getUrlMapping() {
		return SERVLET_PATH + "*";
	}

	@Override
	public String[] getAccessGrantingRoles() {
		return new String[] {"IbisTester"};
	}
}
