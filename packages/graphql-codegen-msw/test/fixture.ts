// The schema and operations the plugin's specs generate from. The files
// beside this one are generated from them: `bun run generated:write`.
import { constraintTypeDefs } from '@softistx/graphql-validation';
import { buildSchema, parse } from 'graphql';

export const sdl = `${constraintTypeDefs}
"""A point in time, ISO 8601 with an offset."""
scalar DateTime

enum Role {
	ADMIN
	MEMBER
}

input PersonInput {
	firstName: String! @constraint(minLength: 2)
	email: String! @constraint(format: "email")
}

input SignUpInput {
	person: PersonInput!
	tags: [String!] @constraint(maxItems: 2)
	birth: DateTime
}

type User {
	id: ID!
	name: String!
	joined: DateTime
}

type Query {
	user(id: ID! @constraint(minLength: 3)): User
	users(first: Int = 10 @constraint(min: 1, max: 50), role: Role): [User!]!
}

type Mutation {
	signUp(input: SignUpInput!): User
}

type Subscription {
	joined: User
	userChanged(id: ID! @constraint(minLength: 3)): User
}
`;

export const schema = buildSchema(sdl);

export const documents = [
	{
		location: 'operations.graphql',
		document: parse(`
			query User($id: ID!) { user(id: $id) { id name joined } }
			query Users($first: Int, $role: Role) { users(first: $first, role: $role) { id } }
			query UserProfile($id: ID!) { user(id: $id) { id ... @defer { name joined } } }
			mutation SignUp($input: SignUpInput!) { signUp(input: $input) { id name } }
			subscription Joined { joined { id } }
			subscription UserChanged($id: ID!) { userChanged(id: $id) { id name } }
		`),
	},
	// An anonymous operation gets no handler.
	{ location: 'anonymous.graphql', document: parse('query { users { id } }') },
];

/** The endpoint the generated handlers answer on. */
export const ENDPOINT = 'https://api.example.com/graphql';
