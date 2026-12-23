// License (career) structure: five tour cards of five stroke tests each, plus the Draw the Break challenge (Train tab).
export type Metric = 'makes' | 'proximity' | 'strokes' | 'read';
export type ReadLevel = 'full' | 'feet' | 'none';
export interface Aids { dots: number; heat: number; contours: number; read: ReadLevel }
export interface Test {
  id: string; name: string; mode: 'strike' | 'draw'; green: string; pin: string;
  /** [distance ft, bearing° from the hole] */
  balls: number[][]; metric: Metric; medals: number[]; desc: string;
  stimp?: number; noise?: number; aids?: Partial<Aids>;
}
export interface License { id: string; name: string; color: string; stimp: number; noise: number; aids: Aids; blurb: string; tests: Test[] }

export const clock = (ft: number, n: number, start = 0): number[][] => Array.from({ length: n }, (_, i) => [ft, start + i * 360 / n]);
export const METRICS: Record<Metric, { label: string; better: 'high' | 'low'; unit: string }> = {
  makes: { label: 'Putts holed', better: 'high', unit: '' },
  proximity: { label: 'Average proximity (first putt)', better: 'low', unit: 'ft' },
  strokes: { label: 'Total strokes to hole out', better: 'low', unit: '' },
  read: { label: 'Average read score', better: 'high', unit: '' },
};
export const LICENSES: License[] = [
  {
    id: 'AM', name: 'Amateur', color: '#86d971', stimp: 10, noise: 0, aids: { dots: 1, heat: 1, contours: 1, read: 'full' },
    blurb: 'Fundamentals on a friendly practice green. Every reading aid allowed.',
    tests: [
      { id: '1-1', name: 'Knee-Knockers', mode: 'strike', green: 'practice', pin: 'Center', balls: clock(4, 5, 18), metric: 'makes', medals: [3, 4, 5], desc: 'Five 4-footers around the clock. Firm pace, centered strike.' },
      { id: '1-2', name: 'Lag Basics', mode: 'strike', green: 'practice', pin: 'Back Left', balls: [[30, 45], [34, 70], [26, 20]], metric: 'proximity', medals: [4, 2.5, 1.5], desc: 'Three long putts. Leave yourself a tap-in.' },
      { id: '1-3', name: 'Up & Down the Hill', mode: 'strike', green: 'practice', pin: 'Center', balls: [[14, 0], [14, 180], [18, 20], [18, 200]], metric: 'proximity', medals: [3, 2, 1.2], desc: 'Alternate uphill and downhill putts. Feel the change in pace.' },
      { id: '1-4', name: 'Side-Hill Fives', mode: 'strike', green: 'practice', pin: 'Center', balls: [[5, 90], [5, 270], [6, 75], [6, 285], [5, 105]], metric: 'makes', medals: [2, 3, 4], desc: 'Five putts across the slope. Pick a spot on the high side and roll it there.' },
      { id: '1-5', name: 'No Three-Putts', mode: 'strike', green: 'practice', pin: 'Front Right', balls: [[24, 300], [20, 250], [26, 285]], metric: 'strokes', medals: [7, 6, 5], desc: 'Hole out three balls. Par is two putts each.' },
    ]
  },
  {
    id: 'CL', name: 'Club', color: '#5bc0eb', stimp: 11, noise: 0, aids: { dots: 1, heat: 0, contours: 1, read: 'full' },
    blurb: 'Classic template greens: the Redan and the Punchbowl.',
    tests: [
      { id: '2-1', name: 'Gather Up', mode: 'strike', green: 'punchbowl', pin: 'Center', balls: [[30, 30], [34, 200], [30, 290]], metric: 'proximity', medals: [4, 2.5, 1.5], desc: 'Long putts off the punchbowl banks. Let the bowl feed the ball.' },
      { id: '2-2', name: 'Six-Footers', mode: 'strike', green: 'redan', pin: 'Back Left', balls: clock(6, 6, 10), metric: 'makes', medals: [3, 4, 5], desc: 'Six putts from 6 ft on a 2% slope. Commit to a line.' },
      { id: '2-3', name: 'Ladder Lag', mode: 'strike', green: 'redan', pin: 'Middle', balls: [[15, 40], [25, 60], [20, 220], [30, 240]], metric: 'proximity', medals: [3.5, 2.2, 1.4], desc: 'Four lengths, two downhill and two uphill. Match the pace to each one.' },
      { id: '2-4', name: 'Bowl Eights', mode: 'strike', green: 'punchbowl', pin: 'Center', balls: clock(8, 6, 0), metric: 'makes', medals: [2, 3, 4], desc: 'Six 8-footers from the bottom of the bowl. Small breaks, every direction.' },
      { id: '2-5', name: 'Redan Hole-Out', mode: 'strike', green: 'redan', pin: 'Front Right', balls: [[28, 240], [22, 300], [25, 200]], metric: 'strokes', medals: [7, 6, 5], desc: 'Three balls to hole out against the Redan slope.' },
    ]
  },
  {
    id: 'CH', name: 'Championship', color: '#b48cf2', stimp: 12, noise: 0, aids: { dots: 0, heat: 0, contours: 1, read: 'full' },
    blurb: 'Big, bold contours: the Biarritz swale and the Double Plateau. No flow dots, no heat map.',
    tests: [
      { id: '3-1', name: 'Through the Swale', mode: 'strike', green: 'biarritz', pin: 'Back Plateau', balls: [[58, 0], [54, 350], [56, 12]], metric: 'proximity', medals: [6, 4, 2.5], desc: 'Front plateau to back plateau, through the Biarritz dip.' },
      { id: '3-2', name: 'Deck to Deck', mode: 'strike', green: 'plateau', pin: 'Back-Right Deck', balls: [[52, 300], [48, 310], [45, 290]], metric: 'proximity', medals: [6, 4, 2.5], desc: 'Climb out of the valley and stop it on the top deck.' },
      { id: '3-3', name: 'Ten-Foot Test', mode: 'strike', green: 'biarritz', pin: 'Front Plateau', balls: clock(10, 5, 0), metric: 'makes', medals: [2, 3, 4], desc: 'The tour average from 10 ft is ~40%. Beat it.' },
      { id: '3-4', name: 'Valley Downhillers', mode: 'strike', green: 'plateau', pin: 'Low Valley', balls: [[25, 300], [22, 290], [27, 130]], metric: 'proximity', medals: [4, 2.5, 1.5], desc: 'Off the decks and down into the valley. Barely touch it.' },
      { id: '3-5', name: 'Championship Hole-Out', mode: 'strike', green: 'plateau', pin: 'Front-Left Deck', balls: [[40, 110], [32, 60], [36, 150]], metric: 'strokes', medals: [7, 6, 5], desc: 'Hole out three balls on the Double Plateau.' },
    ]
  },
  {
    id: 'TO', name: 'Tour', color: '#f2a65a', stimp: 13, noise: 0.010, aids: { dots: 0, heat: 0, contours: 0, read: 'feet' },
    blurb: 'Tour speeds, Bermuda grain and real imperfections. Read with your feet only.',
    tests: [
      { id: '4-1', name: 'Shoulder Speed', mode: 'strike', green: 'crown', pin: 'Back Shoulder', balls: [[30, 320], [26, 295], [28, 340]], metric: 'proximity', medals: [4, 2.5, 1.5], desc: 'Over the crown and down the shoulder at 13 on the Stimp.' },
      { id: '4-2', name: 'Tier Lag', mode: 'strike', green: 'bermuda', pin: 'Front Tier', balls: [[50, 180], [46, 170], [44, 190]], metric: 'proximity', medals: [5, 3, 2], desc: 'Back tier to front tier — down the ramp, into the grain.' },
      { id: '4-3', name: 'Circle Game', mode: 'strike', green: 'crown', pin: 'Crown', balls: clock(5, 8, 0), metric: 'makes', medals: [5, 6, 7], desc: 'Eight 5-footers around the top of the turtleback.' },
      { id: '4-4', name: 'Grain Eights', mode: 'strike', green: 'bermuda', pin: 'Front Tier', balls: clock(8, 6, 0), metric: 'makes', medals: [2, 3, 4], desc: 'Six 8-footers around the hole. The grain runs west: into it is slow, down it is quick.' },
      { id: '4-5', name: 'Tour Hole-Out', mode: 'strike', green: 'bermuda', pin: 'Back Tier', balls: [[30, 0], [26, 330], [32, 20]], metric: 'strokes', medals: [7, 6, 5], desc: 'Up the tier, three balls, hole them all.' },
    ]
  },
  {
    id: 'MA', name: 'Major Champion', color: '#e9c64a', stimp: 14, noise: 0.014, aids: { dots: 0, heat: 0, contours: 0, read: 'none' },
    blurb: 'Sunday-at-a-major conditions. Stimp 14, no aids, imperfect greens.',
    tests: [
      { id: '5-1', name: 'Glass Downhillers', mode: 'strike', green: 'crown', pin: 'Left Shoulder', balls: [[10, 90], [12, 70], [11, 110]], metric: 'makes', medals: [1, 2, 3], desc: 'Downhill off the crown at 14. Just get it rolling.' },
      { id: '5-2', name: 'Swale Lag', mode: 'strike', green: 'biarritz', pin: 'Front Plateau', balls: [[60, 180], [56, 170], [62, 190]], metric: 'proximity', medals: [6, 4, 2.5], desc: 'Back plateau to front, through the swale, downhill and fast.' },
      { id: '5-3', name: 'Pressure Threes', mode: 'strike', green: 'punchbowl', pin: 'Back', balls: clock(3, 10, 0), metric: 'makes', medals: [8, 9, 10], desc: 'Ten 3-footers. Miss one and silver is the best you can do.' },
      { id: '5-4', name: 'Redan Slide', mode: 'strike', green: 'redan', pin: 'Back Left', balls: [[25, 60], [30, 80], [35, 70]], metric: 'proximity', medals: [5, 3, 2], desc: 'Long downhill sliders on the Redan at 14. Start it well right and let it fall.' },
      { id: '5-5', name: 'Final Round', mode: 'strike', green: 'plateau', pin: 'Back Left', balls: [[35, 120], [42, 90], [28, 60], [38, 30]], metric: 'strokes', medals: [9, 8, 7], desc: 'Four balls to hole out on the Double Plateau. Win the major.' },
    ]
  },
];

/** Train-tab challenge: draw the path you expect the ball to roll. Each read keeps the green speed and aids of the
 *  tour card it came from, so they get harder down the list. */
export const DRAW_CHALLENGE: License = {
  id: 'DB', name: 'Draw the Break', color: '#ff9f43', stimp: 11, noise: 0, aids: { dots: 1, heat: 0, contours: 1, read: 'full' },
  blurb: 'Draw the path you expect the ball to roll, all the way to where it would stop. Then watch the real roll.',
  tests: [
      { id: 'D-1', name: 'First Read', mode: 'draw', green: 'practice', pin: 'Center', balls: [[12, 90], [14, 250], [11, 200]], metric: 'read', medals: [55, 68, 80], desc: 'Draw the path you expect the ball to roll — all the way to where it would stop if the hole were covered.', stimp: 10, noise: 0, aids: { dots: 1, heat: 1, contours: 1, read: 'full' } },
      { id: 'D-2', name: 'Redan Reads', mode: 'draw', green: 'redan', pin: 'Middle', balls: [[15, 45], [16, 230], [12, 130]], metric: 'read', medals: [55, 68, 80], desc: 'The Redan tilts hard toward back-left. Predict how much.', stimp: 11, noise: 0, aids: { dots: 1, heat: 0, contours: 1, read: 'full' } },
      { id: 'D-3', name: 'Bowl Reads', mode: 'draw', green: 'punchbowl', pin: 'Left Bank', balls: [[16, 80], [14, 160], [18, 20]], metric: 'read', medals: [55, 68, 80], desc: 'The bowl curls everything toward the middle.', stimp: 11, noise: 0, aids: { dots: 1, heat: 0, contours: 1, read: 'full' } },
      { id: 'D-4', name: 'Plateau Reads', mode: 'draw', green: 'plateau', pin: 'Low Valley', balls: [[18, 300], [20, 120], [15, 45]], metric: 'read', medals: [52, 65, 78], desc: 'Putts falling off the decks into the valley.', stimp: 12, noise: 0, aids: { dots: 0, heat: 0, contours: 1, read: 'full' } },
      { id: 'D-5', name: 'Into the Grain', mode: 'draw', green: 'bermuda', pin: 'Front Tier', balls: [[14, 270], [15, 90], [12, 30]], metric: 'read', medals: [52, 65, 78], desc: 'Bermuda grain toward the water (west) adds break and changes pace.', stimp: 13, noise: 0.010, aids: { dots: 0, heat: 0, contours: 0, read: 'feet' } },
      { id: 'D-6', name: 'Sunday Read', mode: 'draw', green: 'redan', pin: 'Back Left', balls: [[20, 60], [16, 120], [22, 10]], metric: 'read', medals: [50, 63, 76], desc: 'Downhill Redan putts on glass. No reading data.', stimp: 14, noise: 0.014, aids: { dots: 0, heat: 0, contours: 0, read: 'none' } },
  ],
};
/** Old test id → new, from when the draw tests left the tour cards. Saved medals and bests are moved once. */
/** When each card grew to five tests, its hole-out moved to x-5. Cards earned before that stay earned. */
export const TEST_ID_MOVES_3: Record<string, string> = { '1-4': '1-5', '2-3': '2-5', '3-4': '3-5', '4-4': '4-5', '5-4': '5-5' };
export const CARD_TESTS_BEFORE_5: Record<string, string[]> = { AM: ['1-1', '1-2', '1-3', '1-4'], CL: ['2-1', '2-2', '2-3'], CH: ['3-1', '3-2', '3-3', '3-4'], TO: ['4-1', '4-2', '4-3', '4-4'], MA: ['5-1', '5-2', '5-3', '5-4'] };
export const TEST_ID_MOVES: Record<string, string> = { '1-1': '1-1', '1-3': '1-2', '1-4': '1-3', '1-5': '1-4', '2-2': '2-1', '2-3': '2-2', '2-5': '2-3', '3-1': '3-1', '3-3': '3-2', '3-4': '3-3', '3-5': '3-4', '4-2': '4-1', '4-3': '4-2', '4-4': '4-3', '4-5': '4-4', '5-2': '5-1', '5-3': '5-2', '5-4': '5-3', '5-5': '5-4', '1-2': 'D-1', '2-1': 'D-2', '2-4': 'D-3', '3-2': 'D-4', '4-1': 'D-5', '5-1': 'D-6' };
