import { monthlyDemand, shortageIntervals } from "./demand.js";
export function gapsForMonth(state, month) {
  if (!state.schedules[month]) return [];
  return shortageIntervals(state, monthlyDemand(state, month).intervals);
}
