// Utas terpisah untuk menyimulasikan laga tim lain, agar tampilan tidak tersendat.
import { type League, simulateOthers } from "./league";

self.onmessage = (e: MessageEvent<League>) => self.postMessage(simulateOthers(e.data));
