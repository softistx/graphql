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
	type Query {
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
		// 1 + 5 * 1 (id) ... ranges is a list of 5 under section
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
});
