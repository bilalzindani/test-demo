/* Collection data for the concept.
   Every piece here is illustrative: names, prices and copy are written for the demo.
   To use real product photography, add `img`, `imgBack` and `imgBare` URLs to a piece:
   the site will load those instead of the drawn garments. */
(function () {
  const KW = (window.KW = window.KW || {});

  KW.PIECES = [
    {
      id: 'khaddar-kurta', cat: 'Kurtas', type: 'kurta', fabric: 'khaddar',
      name: 'Khaddar Kurta', colour: 'Madder', urdu: 'کھدر کرتا',
      base: '#9b4327', accent: '#e8c88f', price: 5990,
      desc: 'Hand-loomed khaddar, dyed with madder root until it reads like brick at dusk. The slub stays in the weave; nothing is hidden.',
      specs: [['Fabric', 'Handloom khaddar, 280 gsm'], ['Fit', 'Straight, knee length'], ['Detail', 'Chain-stitched yoke at the back']],
      sizes: ['XS', 'S', 'M', 'L', 'XL'], seed: 11,
    },
    {
      id: 'khes-kurta', cat: 'Kurtas', type: 'kurta', fabric: 'khes',
      name: 'Khes Kurta', colour: 'Oat', urdu: 'کھیس کرتا',
      base: '#d6c8ab', ink: '#25262b', accent: '#9b4327', price: 6490,
      desc: 'The checked weave of a Punjabi khes, the blanket every nani keeps folded at the foot of the bed, cut into a kurta.',
      specs: [['Fabric', 'Khes-weave cotton, 300 gsm'], ['Fit', 'Relaxed, deep side slits'], ['Detail', 'Bone buttons']],
      sizes: ['XS', 'S', 'M', 'L', 'XL'], seed: 23,
    },
    {
      id: 'ajrak-kurta', cat: 'Kurtas', type: 'kurta', fabric: 'ajrak',
      name: 'Ajrak Kurta', colour: 'Indigo', urdu: 'اجرک کرتا',
      base: '#1d2a5c', accent: '#9e1f26', price: 7490,
      desc: 'Block-printed in the Sindhi ajrak tradition: indigo, madder red and a careful amount of black, with a printed border at the hem.',
      specs: [['Fabric', 'Block-printed cotton-linen'], ['Fit', 'Straight, knee length'], ['Detail', 'Bordered hem and placket']],
      sizes: ['XS', 'S', 'M', 'L', 'XL'], seed: 37,
    },
    {
      id: 'karandi-shawl', cat: 'Shawls', type: 'shawl', fabric: 'karandi',
      name: 'Karandi Shawl', colour: 'Charcoal', urdu: 'کرنڈی شال',
      base: '#3a3835', accent: '#d9cdb6', accent2: '#9b4327', price: 12990,
      desc: 'Karandi wool woven tight enough to stop a mountain wind and soft enough for the office. Striped borders, hand-twisted fringe.',
      specs: [['Fabric', 'Karandi wool blend'], ['Size', '100 × 225 cm'], ['Detail', 'Hand-twisted fringe']],
      sizes: ['One size'], seed: 41,
    },
    {
      id: 'velvet-waistcoat', cat: 'Waistcoats', type: 'waistcoat', fabric: 'velvet',
      name: 'Velvet Waistcoat', colour: 'Bottle Green', urdu: 'مخمل واسکٹ',
      base: '#21402e', accent: '#c9a24a', price: 8990,
      desc: 'Wedding-season velvet with gold tilla piping. Over a kurta, under a shawl, at every mehndi until March. Turn it around for the boteh.',
      specs: [['Fabric', 'Cotton velvet, satin lining'], ['Fit', 'Tailored, band collar'], ['Detail', 'Tilla boteh on the back']],
      sizes: ['S', 'M', 'L', 'XL'], seed: 53,
    },
    {
      id: 'cable-sweater', cat: 'Knitwear', type: 'sweater', fabric: 'knit',
      name: 'Cable Knit', colour: 'Saffron', urdu: 'اونی سویٹر',
      base: '#c4882c', accent: '#8a5a17', price: 7990,
      desc: 'A chunky cable knit the colour of Lahore haze at four o’clock. Worn over a kurta, the way our fathers wore theirs.',
      specs: [['Fabric', 'Wool blend, 7 gauge'], ['Fit', 'Boxy, dropped shoulder'], ['Detail', 'Three cables, ribbed trims']],
      sizes: ['S', 'M', 'L', 'XL'], seed: 67,
    },
    {
      id: 'quilted-jacket', cat: 'Outerwear', type: 'jacket', fabric: 'quilt',
      name: 'Quilted Jacket', colour: 'Walnut', urdu: 'رضائی جیکٹ',
      base: '#5a3c29', accent: '#c06a3c', price: 11490,
      desc: 'Khaddar outside, light quilting inside. The jacket that lives on the back of a chair from December to February.',
      specs: [['Fabric', 'Khaddar shell, quilted'], ['Fit', 'Regular, stand collar'], ['Detail', 'Rust piping, patch pockets']],
      sizes: ['S', 'M', 'L', 'XL'], seed: 79,
    },
    {
      id: 'phulkari-shawl', cat: 'Shawls', type: 'shawl', fabric: 'phulkari',
      name: 'Phulkari Shawl', colour: 'Maroon', urdu: 'پھلکاری شال',
      base: '#6a1a24', accent: '#e2a42b', accent2: '#ef6f2e', price: 14990,
      desc: 'Golden silk-floss phulkari on a maroon khaddar ground, worked stitch by stitch. Made to be handed down, not handed back.',
      specs: [['Fabric', 'Khaddar, silk-floss embroidery'], ['Size', '110 × 230 cm'], ['Detail', 'Bagh-style all-over work']],
      sizes: ['One size'], seed: 83,
    },
  ];

  /* Items that live on the other walls of the virtual store. */
  KW.STORE = {
    khussa: [
      { id: 'khussa-gold', kind: 'khussa', name: 'Tilla Khussa', colour: 'Gold on Black', base: '#1f1b18', accent: '#d6a842', price: 4990, urdu: 'تلہ کھسہ' },
      { id: 'khussa-maroon', kind: 'khussa', name: 'Velvet Khussa', colour: 'Maroon', base: '#6a1a24', accent: '#e2b25a', price: 4490, urdu: 'مخمل کھسہ' },
      { id: 'khussa-tan', kind: 'khussa', name: 'Leather Khussa', colour: 'Tan', base: '#a8703f', accent: '#f0dcb0', price: 3490, urdu: 'چمڑا کھسہ' },
      { id: 'khussa-ivory', kind: 'khussa', name: 'Pearl Khussa', colour: 'Ivory', base: '#e9dfcc', accent: '#b8893a', price: 4790, urdu: 'موتی کھسہ' },
      { id: 'khussa-green', kind: 'khussa', name: 'Mehndi Khussa', colour: 'Bottle Green', base: '#21402e', accent: '#e2b25a', price: 4490, urdu: 'مہندی کھسہ' },
      { id: 'khussa-indigo', kind: 'khussa', name: 'Ajrak Khussa', colour: 'Indigo', base: '#1d2a5c', accent: '#c23a30', price: 3990, urdu: 'اجرک کھسہ' },
    ],
    accessories: [
      { id: 'topi-sindhi', kind: 'topi', name: 'Sindhi Topi', colour: 'Crimson Mirrorwork', base: '#8e1c22', accent: '#e3b040', price: 1990, urdu: 'سندھی ٹوپی' },
      { id: 'topi-ink', kind: 'topi', name: 'Sindhi Topi', colour: 'Ink & Gold', base: '#20222b', accent: '#d9a842', price: 2190, urdu: 'سندھی ٹوپی' },
      { id: 'potli-rust', kind: 'potli', name: 'Gota Potli', colour: 'Rust', base: '#a2462a', accent: '#e8c070', price: 2490, urdu: 'پوٹلی' },
      { id: 'potli-green', kind: 'potli', name: 'Gota Potli', colour: 'Bottle Green', base: '#21402e', accent: '#e8c070', price: 2490, urdu: 'پوٹلی' },
      { id: 'topi-green', kind: 'topi', name: 'Sindhi Topi', colour: 'Emerald', base: '#1c4a37', accent: '#e9c24f', price: 1990, urdu: 'سندھی ٹوپی' },
      { id: 'potli-ivory', kind: 'potli', name: 'Pearl Potli', colour: 'Ivory', base: '#e9dfcc', accent: '#b8893a', price: 2790, urdu: 'پوٹلی' },
    ],
  };

  KW.LOOKS = [
    { scene: 'north', place: 'Hunza, January', urduPlace: 'ہنزہ', piece: 'karandi-shawl', line: 'The wind comes down off the glacier at four.' },
    { scene: 'fog', place: 'Lahore, in the fog', urduPlace: 'لاہور', piece: 'khaddar-kurta', line: 'You can hear the city before you can see it.' },
    { scene: 'snow', place: 'Murree, first snow', urduPlace: 'مری', piece: 'quilted-jacket', line: 'Chai on the porch, and nobody in a hurry.' },
  ];

  KW.fmt = (n) => 'Rs ' + n.toLocaleString('en-US');
})();
