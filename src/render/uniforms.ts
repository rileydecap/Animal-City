// Global shader uniforms shared by many materials, updated once per frame.
import { uniform } from 'three/tsl';
import { Color, Vector3 } from 'three/webgpu';

export const uWetness = uniform(0);
export const uRain = uniform(0);
export const uFog = uniform(0);
export const uDaylight = uniform(1);
export const uSunDir = uniform(new Vector3(0, 1, 0));
export const uSunColor = uniform(new Color(1, 1, 1));
export const uFogColor = uniform(new Color(0.7, 0.75, 0.8));
export const uWind = uniform(new Vector3(1, 0, 0.3));
/** Tide level in metres (world Y of the mean water surface). */
export const uTide = uniform(0);
