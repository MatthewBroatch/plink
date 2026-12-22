import type { CreateRange } from '../core/types';
import { Range } from './range';

/** The 3D shooting range. See RangeHandle in core/types.ts. */
export const createRange: CreateRange = (host, api) => new Range(host, api);
