import { t } from "elysia";

/**
 * One of a fixed set of strings, as a union of literals. Use this, not `t.UnionEnum`, for optional query params:
 * Elysia 1.4 fills a missing optional `UnionEnum` query param with the enum's first value, which silently turns
 * "no filter" into a filter on that value.
 */
export const oneOf = <T extends string>(values: readonly T[]) => t.Union(values.map((v) => t.Literal(v)));
