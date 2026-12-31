/*
   Larva Vibe - proof of concept, Apache-2.0.
*/
package org.frankframework.larva.api;

import java.io.IOException;
import java.io.InputStream;
import java.net.URL;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.frankframework.http.AbstractHttpServlet;
import org.frankframework.lifecycle.IbisInitializer;

/**
 * Serveert de gebouwde Angular-app (meegebakken in de jar onder {@code /larva-vibe-ui/}) op {@code /iaf/larva-vibe/}.
 * Onbekende paden vallen terug op index.html (client-side routing).
 */
@IbisInitializer
public class LarvaVibeUiServlet extends AbstractHttpServlet {
	private static final long serialVersionUID = 1L;
	private static final String SERVLET_PATH = "/iaf/larva-vibe/";
	private static final String BASE = "/larva-vibe-ui/";

	@Override
	protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
		if (req.getPathInfo() == null) {
			resp.sendRedirect(req.getContextPath() + SERVLET_PATH);
			return;
		}
		String path = req.getPathInfo().replaceFirst("^/+", "");
		if (path.contains("..")) {
			resp.sendError(400);
			return;
		}
		URL resource = path.isEmpty() ? null : LarvaVibeUiServlet.class.getResource(BASE + path);
		boolean index = resource == null || path.endsWith("/");
		if (index) {
			resource = LarvaVibeUiServlet.class.getResource(BASE + "index.html");
		}
		if (resource == null) {
			resp.setContentType("text/plain");
			resp.setStatus(404);
			resp.getWriter().write("The Larva Vibe UI is not bundled in this jar. Build larva-ui first (npm run build), then the jar.");
			return;
		}
		String name = index ? "index.html" : path;
		resp.setContentType(contentType(name));
		resp.setHeader("Cache-Control", index ? "no-cache" : "public, max-age=3600");
		try (InputStream in = resource.openStream()) {
			in.transferTo(resp.getOutputStream());
		}
	}

	private static String contentType(String name) {
		String n = name.toLowerCase();
		if (n.endsWith(".html")) return "text/html;charset=UTF-8";
		if (n.endsWith(".js") || n.endsWith(".mjs")) return "text/javascript;charset=UTF-8";
		if (n.endsWith(".css")) return "text/css;charset=UTF-8";
		if (n.endsWith(".svg")) return "image/svg+xml";
		if (n.endsWith(".png")) return "image/png";
		if (n.endsWith(".ico")) return "image/x-icon";
		if (n.endsWith(".woff2")) return "font/woff2";
		if (n.endsWith(".woff")) return "font/woff";
		if (n.endsWith(".ttf")) return "font/ttf";
		if (n.endsWith(".json")) return "application/json";
		return "application/octet-stream";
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
