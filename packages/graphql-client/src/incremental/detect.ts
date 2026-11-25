import { type DocumentNode, visit } from 'graphql';
import type { Operation } from '../document';

interface Directives {
	readonly defer: boolean;
	readonly stream: boolean;
}

const found = new WeakMap<DocumentNode, Directives>();

function directivesOf(operation: Operation): Directives {
	let result = found.get(operation.node);
	if (result === undefined) {
		result = scan(operation.node);
		found.set(operation.node, result);
	}
	return result;
}

/**
 * Whether an operation selects `@defer` or `@stream`, anywhere in it or in
 * the fragments of its document. Read once per parsed document.
 */
export function isIncremental(operation: Operation): boolean {
	const { defer, stream } = directivesOf(operation);
	return defer || stream;
}

/** Whether it selects `@stream`: a list that may be cut short by a failure. */
export function usesStream(operation: Operation): boolean {
	return directivesOf(operation).stream;
}

function scan(node: DocumentNode): Directives {
	let defer = false;
	let stream = false;
	visit(node, {
		Directive(directive) {
			if (directive.name.value === 'defer') defer = true;
			else if (directive.name.value === 'stream') stream = true;
		},
	});
	return { defer, stream };
}
