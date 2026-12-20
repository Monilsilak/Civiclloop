import { Category } from '../models/index.js';

const c = (name, slug, safetyWeight, slaHours, subcategories) => ({ name, slug, safetyWeight, slaHours, subcategories });

const DEFAULTS = [
  c('Garbage and waste', 'garbage', 4, 72, ['Missed collection', 'Accumulation', 'Overflowing bin']),
  c('Roads', 'roads', 6, 168, ['Pothole', 'Damaged surface', 'Broken footpath']),
  c('Streetlights', 'streetlights', 6, 96, ['Not working', 'Flickering', 'Damaged pole']),
  c('Water', 'water', 7, 48, ['Supply interruption', 'Leakage', 'Contamination']),
  c('Drainage and sewage', 'drainage', 8, 48, ['Blocked drain', 'Sewage overflow', 'Open manhole']),
  c('Public property', 'public-property', 3, 240, ['Park damage', 'Vandalism', 'Broken bench']),
  c('Unsafe public space', 'unsafe-space', 9, 24, ['Obstruction', 'Fallen tree', 'Exposed wiring']),
  c('Illegal dumping', 'illegal-dumping', 5, 120, ['Construction debris', 'Household waste', 'Hazardous waste']),
  c('Public sanitation', 'sanitation', 6, 72, ['Public toilet', 'Stagnant water', 'Dead animal']),
  c('Other infrastructure', 'other', 3, 240, ['Other']),
];

/** Inserts the default categories on a fresh database only, so admin edits are never overwritten. */
export async function ensureDefaultCategories() {
  if ((await Category.estimatedDocumentCount()) === 0) await Category.insertMany(DEFAULTS);
}
