import { HERO_DICT } from "../HeroList.js";

export const ORDER = Object.freeze([107, 104, 116, 106, 110]);
export const SLOTS = Object.freeze([116, 110, 106, 107, 104]);
export const LEVEL_ORDER = Object.freeze([107, 104, 106, 110]);
export const heroName = (id) => HERO_DICT[id]?.name ?? String(id);
