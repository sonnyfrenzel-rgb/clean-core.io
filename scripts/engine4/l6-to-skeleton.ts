/**
 * L6 in today's shape, for the golden half of the switch rule (`l6-golden.ts`) and the benchmark scripts. The adapter
 * itself moved into the product with the switch of engine 3.6.0: `lib/abap/engine4-process.ts`
 * (`docs/design/engine4-go-live.md`). One copy, so the golden measurement and the product read L6 the same way.
 */
export { toProcessSkeleton } from '../../lib/abap/engine4-process';
