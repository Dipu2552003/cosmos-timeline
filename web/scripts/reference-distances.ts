/**
 * Distances OpenNGC does not give, for well-known objects (parsecs).
 *
 * Typed by hand from commonly quoted literature values, NOT downloaded from a
 * catalogue: rounded, and always shown as uncertain "reference value".
 */

const KPC = 1e3;
const MPC = 1e6;

export const REFERENCE_DISTANCES_PC: Readonly<Record<string, number>> = {
  // nebulae and clouds
  NGC1952: 2 * KPC, // M1
  NGC1976: 412, // M42
  NGC1982: 400, // M43
  NGC2237: 1.6 * KPC,
  NGC3372: 2.6 * KPC,
  NGC6960: 730,
  NGC6992: 730,
  NGC7000: 800,
  IC4715: 3 * KPC, // M24
  // Local Group and neighbours
  'ESO056-115': 49.97 * KPC,
  NGC0292: 62 * KPC,
  NGC0224: 765 * KPC,
  NGC0221: 765 * KPC,
  NGC0205: 820 * KPC,
  NGC0598: 860 * KPC,
  NGC6822: 500 * KPC,
  IC1613: 730 * KPC,
  NGC0055: 2 * MPC,
  NGC0300: 1.9 * MPC,
  NGC0253: 3.5 * MPC,
  IC0342: 3.3 * MPC,
  NGC5128: 3.8 * MPC,
  // Messier galaxies
  NGC3031: 3.6 * MPC,
  NGC3034: 3.5 * MPC,
  NGC5236: 4.6 * MPC,
  NGC4736: 5 * MPC,
  NGC4826: 5.3 * MPC,
  NGC5457: 6.9 * MPC,
  NGC4258: 7.3 * MPC,
  NGC5194: 8.6 * MPC,
  NGC5195: 8.6 * MPC,
  NGC5055: 8.9 * MPC,
  NGC4594: 9.6 * MPC,
  NGC0628: 9.8 * MPC,
  NGC3351: 10 * MPC,
  NGC3623: 10.6 * MPC,
  NGC3627: 11 * MPC,
  NGC3368: 11 * MPC,
  NGC3379: 11 * MPC,
  NGC1068: 14 * MPC,
  NGC3556: 14 * MPC,
  NGC4192: 14 * MPC,
  NGC4254: 14 * MPC,
  NGC5866: 15 * MPC,
  NGC4621: 15.4 * MPC,
  NGC4303: 16 * MPC,
  NGC4321: 16 * MPC,
  NGC4382: 16 * MPC,
  NGC4552: 16 * MPC,
  NGC4486: 16.5 * MPC,
  NGC4472: 16.7 * MPC,
  NGC4649: 16.8 * MPC,
  NGC4406: 17 * MPC,
  NGC4374: 18 * MPC,
  NGC4569: 18 * MPC,
  NGC4501: 19 * MPC,
  NGC4548: 19 * MPC,
  NGC4579: 19 * MPC,
  NGC3992: 25 * MPC,
};
