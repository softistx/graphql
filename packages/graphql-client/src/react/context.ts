import {
	createContext,
	createElement,
	type ReactNode,
	useContext,
} from 'react';
import type { GraphQLClient } from '../options';

export const noProvider =
	'No GraphQL client: render this component inside <GraphQLProvider client={client}>';

const ClientContext = createContext<GraphQLClient | undefined>(undefined);

/** @deprecated Use @softistx/riva-react's hooks instead; removed in the next major. See docs/guide/migrate-to-riva.md. */
export interface GraphQLProviderProps {
	/** The client every hook below uses: `createGraphQLClient(…)`. */
	readonly client: GraphQLClient;
	readonly children?: ReactNode;
}

/**
 * Gives the components below it a client, for `useClient` and every hook.
 *
 * @deprecated Use @softistx/riva-react's hooks instead; removed in the next major. See docs/guide/migrate-to-riva.md.
 */
export function GraphQLProvider({
	client,
	children,
}: GraphQLProviderProps): ReactNode {
	return createElement(ClientContext, { value: client }, children);
}

/**
 * The client of the nearest `GraphQLProvider`; throws outside one.
 *
 * @deprecated Use @softistx/riva-react's hooks instead; removed in the next major. See docs/guide/migrate-to-riva.md.
 */
export function useClient(): GraphQLClient {
	const client = useContext(ClientContext);
	if (!client) throw new Error(noProvider);
	return client;
}
