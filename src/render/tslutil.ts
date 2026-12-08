// @ts-nocheck
// Float-safe hash: TSL's hash() casts to uint, so negative inputs collapse.
import { fract, sin, float } from 'three/tsl';

export const h11 = (x: any) => fract(sin(float(x).mul(12.9898).add(0.233)).mul(43758.5453));
