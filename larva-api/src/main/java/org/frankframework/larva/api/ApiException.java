/*
   Larva Vibe - proof of concept, Apache-2.0.
*/
package org.frankframework.larva.api;

/** Fout met een HTTP-status, door de servlet als JSON teruggegeven. */
class ApiException extends RuntimeException {
	private final int status;

	ApiException(int status, String message) {
		super(message);
		this.status = status;
	}

	int getStatus() {
		return status;
	}
}
