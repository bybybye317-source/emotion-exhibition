import {V} from './common.mjs';
import {bookmarks} from './navigation.mjs';

// Only used for the non-WebGL, point-to-point version. Metres in scene space.
export const stations=[
  ...bookmarks(1.778),
  {eye:V(5.073,1.64,-3.21),aim:V(-.22,1.54,.4),fov:60},
  {eye:V(-.247,1.55,-7.15),aim:V(-.40,1.59,-4.35),fov:51},
  bookmarks(.453)[0],
  {eye:V(-.10,1.62,-3.62),aim:V(0,1.62,.16),fov:59}
];
export const sides=[
  [0,0],[-90,0],[180,0],[90,0],[0,90],[0,-90],
];
