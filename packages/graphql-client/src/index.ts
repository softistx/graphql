export type { BatchOptions } from './batch';
export { normalizedCache } from './cache/normalized-cache';
export type {
	CacheKeys,
	EntityRef,
	FieldModifier,
	FragmentOptions,
	GraphQLCache,
	NormalizedCacheOptions,
	PossibleTypes,
	VariablesThen,
} from './cache/types';
export { createGraphQLClient } from './client';
export type { GraphQLDocument } from './document';
export {
	ApiError,
	type ApiErrorEntry,
	type ApiErrorExtensions,
	type ApiErrorParams,
	type ApiFieldError,
	ApiStatusError,
	type ApiStatusErrorOptions,
	ApiUnavailableError,
	CacheMissError,
	isApiError,
	type UnavailableReason,
} from './errors';
export type { FetchPolicy } from './fetch-policy';
export type {
	CompleteResult,
	DeepPartial,
	IncrementalResult,
	QueryCall,
	StreamingResult,
} from './incremental/result';
export type {
	CallOptions,
	GraphQLClient,
	GraphQLClientOptions,
	HttpClientBasedOptions,
	QueryOptions,
	QueryRetry,
	SubscribeOptions,
	Subscription,
	UrlClientOptions,
	VariablesArgs,
} from './options';
export type { PersistedQueries } from './persisted';
export type {
	ObservableQuery,
	QueryObserver,
	QuerySubscription,
} from './watch-query';
