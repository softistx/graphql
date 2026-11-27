import { describe, expect, test } from 'bun:test';
import { buildSchema } from 'graphql';
import { check, limitOf } from '../../test/limits';
import { maxListCost } from './max-list-cost';

const schema = buildSchema(/* GraphQL */ `
	directive @listSize(
		assumedSize: Int
		slicingArguments: [String!]
		sizedFields: [String!]
		requireOneSlicingArgument: Boolean = true
	) on FIELD_DEFINITION

	type Range { id: ID! }
	type Section { id: ID! ranges: [Range!]! @listSize(assumedSize: 5) }
	type Chapter {
		id: ID!
		sections(first: Int): [Section!]! @listSize(assumedSize: 10, slicingArguments: ["first"])
		plain: [Range!]!
		defaulted(first: Int = 7): [Range!]! @listSize(assumedSize: 3)
	}
	interface Node { kids: [Range!]! }
	type Folder implements Node { kids: [Range!]! @listSize(assumedSize: 2) }
	type Bin implements Node { kids: [Range!]! }
	type Edge { node: Range! }
	type Connection { edges: [Edge!]! }
	interface Tagged { tags: [Range!]! @listSize(assumedSize: 2) }
	type Red implements Tagged { tags: [Range!]! @listSize(assumedSize: 2) }
	type Blue implements Tagged { tags: [Range!]! @listSize(assumedSize: 6) }
	type Query {
		conn: Connection @listSize(assumedSize: 4)
		tagged: [Tagged!]! @listSize(assumedSize: 1)
		chapters: [Chapter!]! @listSize(assumedSize: 20)
		chapter: Chapter
		nodes: [Node!]! @listSize(assumedSize: 1)
	}
`);

const options = { budget: 0, defaultFirst: 100 };

function costOf(source: string): number {
	const [error] = check(source, [maxListCost(options)], schema);
	return limitOf(error).cost as number;
}

describe('maxListCost and @listSize', () => {
	test('a field with assumedSize and no slicing argument counts as that size', () => {
		// chapter 1, sections 1 + 1 slice, ranges 1 + 5 ids
		expect(costOf('{ chapter { sections(first: 1) { ranges { id } } } }')).toBe(
			1 + (1 + 1 * (1 + 5 * 1)),
		);
		// chapters: 20; sections: assumed 10; ranges: assumed 5
		expect(costOf('{ chapters { sections { ranges { id } } } }')).toBe(
			1 + 20 * (1 + 10 * (1 + 5 * 1)),
		);
	});

	test('a slicing argument that is given wins over assumedSize', () => {
		expect(costOf('{ chapter { sections(first: 2) { id } } }')).toBe(
			1 + (1 + 2 * 1),
		);
	});

	test('assumedSize replaces defaultFirst and the SDL default when nothing is given', () => {
		expect(costOf('{ chapter { defaulted { id } } }')).toBe(1 + (1 + 3 * 1));
		expect(costOf('{ chapter { defaulted(first: 7) { id } } }')).toBe(
			1 + (1 + 7 * 1),
		);
	});

	test('a list without the directive stays at defaultFirst', () => {
		expect(costOf('{ chapter { plain { id } } }')).toBe(1 + (1 + 100 * 1));
	});

	test('on an interface the largest of the possible types counts', () => {
		// Bin.kids has no directive: defaultFirst 100 wins over Folder's 2
		expect(costOf('{ nodes { kids { id } } }')).toBe(1 + 1 * (1 + 100 * 1));
	});

	test('a connection field handing assumedSize to its edges', () => {
		// conn 1 + edges (1 + 4 * (node 1 + id 1))
		expect(costOf('{ conn { edges { node { id } } } }')).toBe(1 + (1 + 4 * 2));
	});

	test('on an interface every definition carrying it, the largest counts', () => {
		// tagged 1 + 1 * (tags 1 + 6 ids)
		expect(costOf('{ tagged { tags { id } } }')).toBe(1 + 1 * (1 + 6 * 1));
	});

	test('assumedSize 0 counts as an empty list', () => {
		const zero = buildSchema(`
			directive @listSize(assumedSize: Int) on FIELD_DEFINITION
			type Query { a: [Query!]! @listSize(assumedSize: 0) id: ID }
		`);
		const [error] = check('{ a { id } }', [maxListCost(options)], zero);
		expect(limitOf(error).cost).toBe(1);
	});
});
