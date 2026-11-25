import { type DocumentNode, visit } from 'graphql';
import type { Operation } from '../document';

const found = new WeakMap<DocumentNode, boolean>();

/**
 * Whether an operation selects `@defer` or `@stream`, anywhere in it or in
 * the fragments of its document. Read once per parsed document.
 */
export function isIncremental(operation: Operation): boolean {
	let result = found.get(operation.node);
	if (result === undefined) {
		result = hasIncrementalDirective(operation.node);
		found.set(operation.node, result);
	}
	return result;
}

function hasIncrementalDirective(node: DocumentNode): boolean {
	let seen = false;
	visit(node, {
		Directive(directive) {
			if (
				directive.name.value === 'defer' ||
				directive.name.value === 'stream'
			) {
				seen = true;
				return false;
			}
			return undefined;
		},
	});
	return seen;
}
