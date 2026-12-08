// Friendly names for harbour landmarks, used in goals, bubbles and the compass.
import { Vector3 } from 'three/webgpu';
import type { Harbor } from '../world/harbor';

export interface Place { id: string; label: string; short: string; pos: Vector3 }

const NAMES: Record<string, [string, string]> = {
  'old pier': ['the old pier', 'Old pier'],
  'main pier end': ['the end of the main pier', 'Main pier'],
  'piling 1': ['your piling', 'Your piling'],
  'piling 2': ['the short piling', 'Short piling'],
  'piling 3': ['the tall piling', 'Tall piling'],
  'boat 1': ['the Marigold (blue boat)', 'Marigold'],
  'boat 2': ['the Sea Biscuit (red boat)', 'Sea Biscuit'],
  'boat 3': ['the Little Gull (green boat)', 'Little Gull'],
  'fish market': ['the fish market', 'Fish market'],
  'roof -40': ['the cream house roof', 'Cream roof'],
  'roof -5': ['the red house roof', 'Red roof'],
  'roof 7': ['the green house roof', 'Green roof'],
  'roof 21': ['the warehouse roof', 'Warehouse'],
  'roof 38': ['the end house roof', 'End roof'],
  'clock tower': ['the clock tower balcony in Old Town', 'Clock tower'],
  'cafe': ['the café terrace in Old Town', 'Café'],
  'fountain': ['the fountain in Old Town square', 'Fountain'],
  'bakery roof': ['the bakery roof in Old Town', 'Bakery roof'],
  'cafe roof': ['the café roof in Old Town', 'Café roof'],
  'north roof': ['the rooftops by the clock tower', 'North roofs'],
};

export function buildPlaces(h: Harbor): Place[] {
  return Object.entries(h.places)
    .filter(([id]) => NAMES[id])
    .map(([id, pos]) => ({ id, label: NAMES[id][0], short: NAMES[id][1], pos: pos.clone() }));
}
