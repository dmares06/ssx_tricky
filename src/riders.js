// Signature tricks: 0 Halo Spin (board helicopters under the rider), 1 Atlas Press (laid-out barrel roll,
// board pressed out behind), 2 Comet Dive (head-first superman front flip).
// The four selectable riders: looks (all generated in code) and stats.
// Stats are 1..5; physics turns them into multipliers (see RiderPhysics.setStats).
export const RIDERS = [
  { id: 'kai', name: 'KAI VANCE', tag: 'All-rounder', ultra: { name: 'Halo Spin', type: 0 }, stats: { speed: 3, air: 3, tricks: 3, stability: 3 },
    look: { jacket: '#d8401f', yoke: '#1c2433', stripe: '#ffd23c', pants: '#27313f', pantStripe: '#d8401f', glove: '#15181e',
      gear: 'helmet', helmet: '#f1f1ee', lens: ['#ffb21e', '#ff5a1f'], skin: '#e0ad88', hair: null, scarf: null, beard: false,
      board: ['#ffcf2e', '#ff5a1f'], h: 1.0, bulk: 1.0 } },
  { id: 'mika', name: 'MIKA FROST', tag: 'Speedster', ultra: { name: 'Comet Dive', type: 2 }, stats: { speed: 5, air: 2, tricks: 3, stability: 2 },
    look: { jacket: '#11a7a0', yoke: '#f4f6f8', stripe: '#ff3d7a', pants: '#f0f2f5', pantStripe: '#11a7a0', glove: '#ff3d7a',
      gear: 'helmet', helmet: '#15181e', lens: ['#59d8ff', '#7a4dff'], skin: '#f0c4a4', hair: '#e8c56a', scarf: null, beard: false,
      board: ['#19d3c5', '#7a4dff'], h: 0.96, bulk: 0.9 } },
  { id: 'zee', name: 'ZEE OKORO', tag: 'Trickster', ultra: { name: 'Halo Spin', type: 0 }, stats: { speed: 2, air: 4, tricks: 5, stability: 1 },
    look: { jacket: '#6b3fd4', yoke: '#b6f23a', stripe: '#15181e', pants: '#1b1d26', pantStripe: '#b6f23a', glove: '#b6f23a',
      gear: 'beanie', helmet: '#b6f23a', lens: ['#ff6ad5', '#ffd23c'], skin: '#8a5a3c', hair: null, scarf: '#ffd23c', beard: false,
      board: ['#b6f23a', '#6b3fd4'], h: 0.95, bulk: 0.94 } },
  { id: 'bruno', name: 'BRUNO HALE', tag: 'Tank', ultra: { name: 'Atlas Press', type: 1 }, stats: { speed: 3, air: 2, tricks: 2, stability: 5 },
    look: { jacket: '#5d6b2f', yoke: '#e8782a', stripe: '#f1e9d8', pants: '#3a2f27', pantStripe: '#e8782a', glove: '#2a211b',
      gear: 'helmet', helmet: '#e8782a', lens: ['#cfd8e6', '#4a6fa5'], skin: '#d9a17c', hair: null, scarf: null, beard: true,
      board: ['#e8782a', '#3a2f27'], h: 1.07, bulk: 1.18 } },
];
