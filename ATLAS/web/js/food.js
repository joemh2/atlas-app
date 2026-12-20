// Built-in nutrition table and a parser for things like "two eggs and a slice of toast with butter".
// Values are typical estimates per 100 g (or 100 ml for drinks) from standard food tables.
import { numberize } from './util.js';

// [names, kcal/100g, protein g/100g, default portion label, grams in default portion, {other portions in grams}]
export const FOODS = [
  // fruit
  ['apple|apples', 52, 0.3, 'medium apple', 182],
  ['banana|bananas', 89, 1.1, 'medium banana', 118],
  ['orange|oranges', 47, 0.9, 'orange', 131],
  ['pear|pears', 57, 0.4, 'pear', 178],
  ['grapes|grape', 69, 0.7, 'handful', 80, { bunch: 150, cup: 150, bowl: 150 }],
  ['strawberries|strawberry', 32, 0.7, 'handful', 80, { punnet: 400, cup: 150, bowl: 150 }],
  ['blueberries|blueberry', 57, 0.7, 'handful', 80, { punnet: 150, cup: 150, bowl: 150 }],
  ['raspberries|raspberry', 52, 1.2, 'handful', 80, { punnet: 150 }],
  ['watermelon', 30, 0.6, 'slice', 280],
  ['melon|cantaloupe', 34, 0.8, 'slice', 160],
  ['pineapple', 50, 0.5, 'slice', 85],
  ['mango|mangoes', 60, 0.8, 'mango', 200],
  ['kiwi|kiwis|kiwi fruit', 61, 1.1, 'kiwi', 69],
  ['peach|peaches', 39, 0.9, 'peach', 150],
  ['nectarine|nectarines', 44, 1.1, 'nectarine', 142],
  ['plum|plums', 46, 0.7, 'plum', 66],
  ['cherries|cherry', 63, 1.1, 'handful', 80],
  ['avocado|avocados', 160, 2, 'avocado', 150, { half: 75 }],
  ['dates|date|medjool dates', 277, 1.8, 'date', 24],
  ['raisins|sultanas', 299, 3.1, 'handful', 30, { box: 14 }],
  ['grapefruit', 42, 0.8, 'half grapefruit', 123],
  ['clementine|clementines|satsuma|satsumas|mandarin|mandarins|tangerine|tangerines', 47, 0.9, 'clementine', 74],
  ['apricot|apricots', 48, 1.4, 'apricot', 35],
  ['fig|figs', 74, 0.8, 'fig', 50],
  ['fruit salad', 50, 0.6, 'bowl', 150],
  // vegetables and sides
  ['carrot|carrots', 41, 0.9, 'carrot', 61],
  ['broccoli', 34, 2.8, 'portion', 80],
  ['cauliflower', 25, 1.9, 'portion', 80],
  ['peas', 81, 5.4, 'portion', 80],
  ['sweetcorn|corn', 86, 3.3, 'portion', 80],
  ['corn on the cob', 96, 3.4, 'cob', 90],
  ['spinach', 23, 2.9, 'portion', 80],
  ['mushrooms|mushroom', 22, 3.1, 'portion', 80],
  ['tomato|tomatoes', 18, 0.9, 'tomato', 123],
  ['cherry tomatoes', 18, 0.9, 'handful', 80],
  ['cucumber', 15, 0.7, 'portion', 80],
  ['salad|side salad|green salad|lettuce', 17, 1.2, 'side salad', 100, { bowl: 150 }],
  ['pepper|peppers|bell pepper', 26, 1, 'pepper', 120],
  ['onion|onions', 40, 1.1, 'onion', 110],
  ['potato|potatoes|boiled potatoes|new potatoes', 87, 1.9, 'medium potato', 170],
  ['jacket potato|baked potato', 93, 2.5, 'jacket potato', 180],
  ['sweet potato|sweet potatoes', 90, 2, 'sweet potato', 130],
  ['mashed potato|mashed potatoes|mash', 106, 1.9, 'portion', 150],
  ['roast potatoes|roast potato|roasties', 149, 2.6, 'roast potato', 50, { portion: 150 }],
  ['chips|fries|french fries|chip shop chips', 240, 3, 'portion', 150, { large: 250, small: 100, medium: 150 }],
  ['baked beans|beans', 78, 4.7, 'half tin', 207, { tin: 415, can: 415, portion: 207 }],
  ['green beans', 31, 1.8, 'portion', 80],
  ['brussels sprouts|sprouts', 42, 3.4, 'portion', 80],
  ['parsnips|parsnip|roast parsnips', 100, 1.3, 'portion', 80],
  ['coleslaw', 150, 1, 'portion', 50],
  ['edamame', 121, 12, 'portion', 80],
  // bread and bakery
  ['bread|white bread|slice of bread|toast', 240, 9, 'slice', 36, { loaf: 800, sandwich: 72 }],
  ['wholemeal bread|brown bread|whole wheat bread|granary bread|wholemeal toast|brown toast', 220, 10, 'slice', 36],
  ['bagel|bagels', 257, 10, 'bagel', 95],
  ['croissant|croissants', 406, 8.2, 'croissant', 57],
  ['pain au chocolat', 420, 7, 'pain au chocolat', 60],
  ['crumpet|crumpets', 170, 6, 'crumpet', 55],
  ['english muffin', 227, 8.9, 'muffin', 57],
  ['muffin|muffins|blueberry muffin|chocolate muffin', 375, 5, 'muffin', 110],
  ['scone|scones', 360, 7, 'scone', 70],
  ['tortilla|tortilla wrap', 310, 8, 'tortilla', 64],
  ['pitta|pita|pitta bread', 275, 9, 'pitta', 60],
  ['naan|naan bread', 290, 9, 'naan', 130],
  ['bread roll|roll|bun|brioche bun', 265, 9, 'roll', 60],
  ['garlic bread', 350, 8, 'slice', 35],
  ['doughnut|donut|doughnuts|donuts', 420, 5, 'doughnut', 60],
  ['cinnamon roll|cinnamon bun', 380, 6, 'roll', 90],
  ['pancake|pancakes', 227, 6, 'pancake', 60],
  ['waffle|waffles', 291, 8, 'waffle', 75],
  // breakfast
  ['porridge|oatmeal', 91, 4.5, 'bowl', 290],
  ['oats|rolled oats', 375, 13, 'portion (40 g)', 40],
  ['cereal|cornflakes|bran flakes|cheerios|rice krispies', 109, 4.3, 'bowl (with milk)', 155],
  ['granola', 450, 10, 'portion', 45],
  ['muesli', 360, 10, 'portion', 50],
  ['weetabix|wheat biscuits', 362, 12, 'biscuit', 19],
  ['yogurt|yoghurt|natural yogurt|natural yoghurt|plain yogurt', 70, 4, 'pot', 150],
  ['greek yogurt|greek yoghurt|greek style yogurt', 97, 9, 'pot', 170],
  ['fruit yogurt|fruit yoghurt|strawberry yogurt', 95, 4, 'pot', 125],
  ['egg|eggs|boiled egg|boiled eggs|poached egg|poached eggs|large egg', 143, 12.6, 'egg', 50],
  ['fried egg|fried eggs', 196, 13.6, 'egg', 46],
  ['scrambled eggs|scrambled egg', 166, 11, 'portion (2 eggs)', 125],
  ['omelette|omelet', 154, 10.6, 'omelette (3 eggs)', 180],
  ['bacon|rasher|rashers|bacon rasher|bacon rashers', 290, 23, 'rasher', 25],
  ['sausage|sausages|pork sausage|pork sausages', 294, 14, 'sausage', 57],
  ['black pudding', 300, 10, 'slice', 30],
  ['hash brown|hash browns', 200, 2, 'hash brown', 45],
  ['full english|full english breakfast|fry up|fry-up|cooked breakfast', 170, 9, 'plate', 500],
  ['beans on toast', 123, 5.3, 'plate', 300],
  ['cheese on toast', 290, 12.5, 'slice', 80],
  ['avocado toast|avo toast', 210, 5, 'slice', 120],
  ['bacon sandwich|bacon butty|bacon roll|bacon sarnie', 270, 13, 'sandwich', 150],
  ['sausage sandwich|sausage butty|sausage sarnie', 280, 11, 'sandwich', 160],
  // dairy, spreads, sauces
  ['milk|semi skimmed milk|semi-skimmed milk', 46, 3.4, 'glass', 250, { splash: 30, dash: 30, cup: 240, pint: 568, minor: 30 }],
  ['whole milk|full fat milk', 64, 3.3, 'glass', 250, { splash: 30, minor: 30 }],
  ['skimmed milk|skim milk', 34, 3.4, 'glass', 250, { splash: 30, minor: 30 }],
  ['oat milk|almond milk|soy milk|soya milk', 45, 1, 'glass', 250, { splash: 30, minor: 30 }],
  ['cheese|cheddar|cheddar cheese|grated cheese', 403, 25, 'slice', 20, { block: 200, chunk: 30, portion: 30, handful: 30 }],
  ['mozzarella', 280, 22, 'portion', 50, { ball: 125 }],
  ['feta', 264, 14, 'portion', 30],
  ['brie|camembert', 334, 21, 'portion', 30],
  ['parmesan', 431, 38, 'tablespoon', 5],
  ['cottage cheese', 98, 11, 'portion', 100],
  ['cream cheese|soft cheese', 250, 6, 'tablespoon', 15],
  ['butter', 717, 0.9, 'teaspoon', 5, { knob: 10, tablespoon: 14, pat: 5 }],
  ['margarine|spread|flora', 530, 0.2, 'teaspoon', 5],
  ['peanut butter', 588, 25, 'tablespoon', 16, { teaspoon: 5 }],
  ['nutella|chocolate spread', 539, 6, 'tablespoon', 15],
  ['jam|marmalade', 260, 0.4, 'serving', 15],
  ['honey', 304, 0.3, 'teaspoon', 7, { tablespoon: 21 }],
  ['sugar', 387, 0, 'teaspoon', 4, { tablespoon: 12, cube: 4, lump: 4 }],
  ['olive oil|oil|vegetable oil|cooking oil', 884, 0, 'tablespoon', 14, { teaspoon: 5 }],
  ['mayonnaise|mayo', 680, 1, 'tablespoon', 14],
  ['ketchup|tomato ketchup|tomato sauce', 112, 1.2, 'tablespoon', 15],
  ['brown sauce|bbq sauce|barbecue sauce', 120, 1, 'tablespoon', 15],
  ['hummus|houmous|humous', 250, 7, 'portion', 50],
  ['guacamole', 155, 2, 'portion', 50],
  ['salsa', 30, 1.5, 'portion', 50],
  ['cream|double cream|single cream', 450, 1.7, 'tablespoon', 15, { minor: 15 }],
  ['whipped cream|squirty cream', 257, 3, 'portion', 30],
  ['ice cream', 207, 3.5, 'scoop', 66, { tub: 500, bowl: 130 }],
  ['custard', 100, 3, 'portion', 120],
  // meat, fish and protein
  ['chicken|chicken breast|grilled chicken|chicken breasts', 165, 31, 'breast', 172, { portion: 120 }],
  ['chicken thigh|chicken thighs', 209, 26, 'thigh', 80],
  ['roast chicken', 190, 28, 'portion', 140],
  ['chicken wings|chicken wing|wings', 290, 27, 'wing', 35],
  ['chicken nuggets|nuggets|chicken nugget|nugget', 296, 15, 'nugget', 17, { box: 102, portion: 102 }],
  ['fried chicken|kfc', 260, 19, 'piece', 120, { bucket: 1200 }],
  ['turkey|turkey breast|roast turkey', 147, 30, 'portion', 100],
  ['beef|roast beef', 200, 28, 'portion', 100],
  ['steak|sirloin|ribeye|rib eye|fillet steak', 230, 27, 'steak', 200],
  ['mince|beef mince|minced beef', 250, 26, 'portion', 125],
  ['burger|hamburger|beef burger|burgers', 255, 13, 'burger', 200],
  ['cheeseburger|cheese burger', 263, 14, 'cheeseburger', 120],
  ['big mac', 257, 12, 'big mac', 219],
  ['hot dog|hotdog', 250, 10, 'hot dog', 100],
  ['pork chop|pork chops', 230, 27, 'chop', 150],
  ['lamb|lamb chop|lamb chops', 290, 25, 'chop', 90],
  ['ham', 145, 21, 'slice', 25],
  ['salami|pepperoni|chorizo', 400, 22, 'slice', 10],
  ['kebab|doner kebab|doner', 250, 14, 'kebab', 350],
  ['chicken kebab|shish kebab|shish', 160, 15, 'kebab', 350],
  ['salmon|salmon fillet', 208, 20, 'fillet', 120],
  ['tuna|tinned tuna|tuna steak', 116, 26, 'tin (drained)', 112],
  ['cod|haddock|white fish|fish', 105, 23, 'fillet', 140],
  ['fish fingers|fish finger', 220, 12, 'fish finger', 28],
  ['fish and chips|fish & chips|fish n chips|fish an chips', 200, 7, 'portion', 500],
  ['battered fish|battered cod|battered haddock', 230, 14, 'fillet', 200],
  ['prawns|shrimp|prawn', 99, 24, 'portion', 100],
  ['sushi|nigiri|maki|sushi roll', 150, 6, 'piece', 30, { pack: 200, box: 200 }],
  ['tofu', 144, 17, 'portion', 100],
  ['falafel|falafels', 333, 13, 'falafel', 17],
  // meals
  ['pizza', 266, 11, 'slice', 107, { whole: 800, pizza: 800, half: 400, small: 500, medium: 700, large: 900 }],
  ['spaghetti bolognese|spag bol|bolognese|spaghetti bol', 130, 7, 'plate', 400],
  ['lasagne|lasagna', 135, 8, 'portion', 350],
  ['pasta|spaghetti|penne|fusilli|macaroni', 158, 5.8, 'portion', 200, { bowl: 250, plate: 250 }],
  ['carbonara|pasta carbonara|spaghetti carbonara', 180, 8, 'plate', 350],
  ['mac and cheese|macaroni cheese|mac n cheese|macaroni and cheese', 165, 7, 'portion', 300],
  ['pasta bake', 150, 7, 'portion', 350],
  ['rice|white rice|boiled rice|basmati rice', 130, 2.7, 'portion', 180, { cup: 158, bowl: 200 }],
  ['brown rice', 123, 2.7, 'portion', 180],
  ['fried rice|egg fried rice', 165, 4, 'portion', 250],
  ['noodles|egg noodles|rice noodles', 138, 4.5, 'portion', 200],
  ['instant noodles|pot noodle|super noodles|ramen noodles', 440, 9, 'packet', 85, { pot: 90 }],
  ['ramen', 90, 4.5, 'bowl', 550],
  ['chow mein', 120, 6, 'portion', 350],
  ['stir fry|stir-fry', 100, 7, 'portion', 350],
  ['curry|chicken curry|tikka masala|chicken tikka masala|korma|chicken korma|jalfrezi|madras|butter chicken', 140, 10, 'portion', 350],
  ['dal|dahl|daal|lentil curry', 116, 6, 'portion', 250],
  ['chilli|chili|chilli con carne|chili con carne', 105, 8, 'portion', 300],
  ['stew|beef stew', 95, 8, 'bowl', 350],
  ['soup|tomato soup|vegetable soup|chicken soup', 45, 1.5, 'bowl', 300, { can: 400, tin: 400 }],
  ["shepherd's pie|shepherds pie|cottage pie", 110, 6, 'portion', 350],
  ['roast dinner|sunday roast', 130, 8, 'plate', 550],
  ['christmas dinner', 140, 9, 'plate', 650],
  ['risotto', 140, 4, 'portion', 300],
  ['paella', 150, 8, 'portion', 350],
  ['burrito|burritos', 200, 9, 'burrito', 350],
  ['taco|tacos', 210, 9, 'taco', 80],
  ['nachos', 300, 8, 'portion', 200],
  ['quesadilla', 290, 13, 'quesadilla', 180],
  ['sandwich|sandwiches|sarnie|butty', 220, 10, 'sandwich', 180],
  ['chicken sandwich|chicken mayo sandwich|chicken salad sandwich', 230, 12, 'sandwich', 190],
  ['tuna sandwich|tuna mayo sandwich|tuna mayo', 230, 11, 'sandwich', 190],
  ['cheese sandwich|ham sandwich|ham and cheese sandwich|cheese and pickle sandwich', 260, 12, 'sandwich', 160],
  ['blt|blt sandwich', 240, 10, 'sandwich', 180],
  ['wrap|chicken wrap|wraps', 220, 11, 'wrap', 200],
  ['toastie|cheese toastie|ham and cheese toastie|toasted sandwich', 300, 13, 'toastie', 150],
  ['panini', 260, 12, 'panini', 200],
  ['sausage roll|sausage rolls', 330, 9, 'sausage roll', 100],
  ['pasty|cornish pasty|pasties', 260, 6.5, 'pasty', 200],
  ['pie|meat pie|steak pie|chicken pie|steak and ale pie', 270, 8, 'pie', 200],
  ['quiche', 260, 9, 'slice', 125],
  ['scotch egg', 240, 11, 'scotch egg', 113],
  ['pork pie', 360, 10, 'pork pie', 75],
  ['samosa|samosas', 260, 5, 'samosa', 60],
  ['spring roll|spring rolls', 220, 5, 'spring roll', 50],
  ['onion bhaji|bhaji|bhajis', 250, 5, 'bhaji', 50],
  ['poppadom|poppadoms|papadum|popadom', 500, 13, 'poppadom', 13],
  ['yorkshire pudding|yorkshire puddings|yorkshire', 250, 8, 'yorkshire pudding', 30],
  ['stuffing', 200, 5, 'ball', 40],
  ['pigs in blankets|pig in blanket|pigs in blanket', 300, 13, 'piece', 20],
  ['gravy', 40, 1, 'portion', 70],
  ['caesar salad', 150, 8, 'bowl', 250],
  ['chicken salad', 110, 12, 'bowl', 250],
  ['poke bowl|poke', 150, 9, 'bowl', 400],
  // snacks and sweets
  ['crisps|packet of crisps|bag of crisps', 520, 6, 'packet', 25, { 'sharing bag': 150, bag: 25, packet: 25 }],
  ['popcorn', 470, 9, 'portion', 30, { bag: 100, tub: 150 }],
  ['pretzels|pretzel', 380, 10, 'handful', 30],
  ['chocolate|chocolate bar|milk chocolate|dairy milk', 535, 7.6, 'bar', 45, { square: 6, piece: 6, chunk: 6, block: 6, 'sharing bar': 110 }],
  ['dark chocolate', 598, 7.8, 'square', 10, { bar: 100 }],
  ['kitkat|kit kat', 518, 6.5, 'bar', 41.5, { finger: 10.4 }],
  ['mars bar|mars', 450, 4, 'bar', 51],
  ['snickers', 488, 8.5, 'bar', 48],
  ['twix', 495, 4.5, 'bar', 50],
  ['chocolate orange', 530, 6, 'segment', 8.75, { whole: 157 }],
  ['sweets|haribo|gummy bears|jelly babies|wine gums|gummies', 343, 6.9, 'handful', 30, { bag: 140, packet: 140 }],
  ['biscuit|biscuits|digestive|digestives', 480, 7, 'biscuit', 15],
  ['chocolate digestive|chocolate digestives|chocolate biscuit|chocolate biscuits', 490, 6.5, 'biscuit', 17],
  ['rich tea', 450, 7, 'biscuit', 8],
  ['hobnob|hobnobs', 470, 7, 'biscuit', 16],
  ['custard cream|custard creams|bourbon|bourbons', 480, 5, 'biscuit', 12],
  ['jaffa cake|jaffa cakes', 380, 4, 'jaffa cake', 12],
  ['oreo|oreos', 480, 4.5, 'cookie', 11],
  ['cookie|cookies|chocolate chip cookie', 490, 5.5, 'cookie', 30],
  ['cake|slice of cake|sponge cake|victoria sponge', 400, 4.5, 'slice', 80],
  ['chocolate cake', 390, 5, 'slice', 90],
  ['carrot cake', 410, 4.5, 'slice', 100],
  ['cheesecake', 321, 5.5, 'slice', 100],
  ['brownie|brownies', 466, 5, 'brownie', 60],
  ['flapjack|flapjacks', 450, 5, 'flapjack', 70],
  ['cereal bar|granola bar|breakfast bar', 420, 6, 'bar', 35],
  ['protein bar', 360, 33, 'bar', 60],
  ['protein shake|whey|protein powder|whey protein|shake', 380, 75, 'scoop', 30],
  ['rice cake|rice cakes', 387, 8, 'rice cake', 9],
  ['crackers|cracker|cream crackers|crispbread', 440, 9, 'cracker', 8],
  ['mince pie|mince pies', 400, 4, 'mince pie', 55],
  ['christmas pudding', 300, 3, 'portion', 100],
  ['stollen', 390, 6, 'slice', 50],
  ['gingerbread|gingerbread man', 400, 5, 'gingerbread man', 40],
  ['candy cane|candy canes', 400, 0, 'candy cane', 14],
  ['trifle', 160, 3, 'portion', 150],
  ['apple crumble|crumble', 230, 2.5, 'portion', 150],
  ['apple pie', 265, 2.4, 'slice', 125],
  ['jelly', 60, 1.2, 'pot', 125],
  ['nuts|mixed nuts', 607, 20, 'handful', 30],
  ['almonds|almond', 579, 21, 'handful', 30, { almond: 1.2, nut: 1.2 }],
  ['walnuts|walnut', 654, 15.2, 'walnut', 4.5, { handful: 30, half: 2.25 }],
  ['cashews|cashew nuts|cashew', 553, 18, 'handful', 30],
  ['peanuts|peanut', 567, 26, 'handful', 30],
  ['pistachios|pistachio', 560, 20, 'handful', 30],
  ['brazil nuts|brazil nut', 659, 14, 'nut', 5, { handful: 30 }],
  ['hazelnuts|hazelnut', 628, 15, 'handful', 30],
  ['macadamia|macadamias|macadamia nuts', 718, 8, 'handful', 30],
  ['pumpkin seeds|sunflower seeds|seeds', 570, 25, 'tablespoon', 10],
  ['chia seeds', 486, 17, 'tablespoon', 12],
  ['trail mix', 460, 13, 'handful', 40],
  // drinks
  ['coffee|black coffee|americano|espresso|filter coffee', 2, 0.1, 'cup', 240, { shot: 30, mug: 300 }],
  ['latte|caffe latte', 45, 3, 'regular latte', 350, { small: 250, large: 470, tall: 350, grande: 470, venti: 590 }],
  ['cappuccino', 35, 2.4, 'regular cappuccino', 350, { small: 250, large: 470 }],
  ['flat white', 50, 3.3, 'flat white', 230],
  ['mocha', 75, 3, 'regular mocha', 350, { large: 470 }],
  ['hot chocolate', 77, 3.5, 'mug', 300],
  ['tea|cup of tea|cuppa|builders tea|english breakfast tea', 7, 0.3, 'mug', 250, { cup: 200 }],
  ['green tea|herbal tea|peppermint tea', 1, 0, 'cup', 250],
  ['orange juice|juice|apple juice|oj', 45, 0.7, 'glass', 250, { carton: 1000, bottle: 330 }],
  ['smoothie', 55, 1, 'bottle', 250],
  ['cola|coke|coca cola|coca-cola|pepsi|fizzy drink|soda|lemonade|fanta|sprite|irn bru|dr pepper', 42, 0, 'can', 330, { bottle: 500, glass: 250 }],
  ['diet coke|coke zero|pepsi max|diet cola|diet lemonade|diet pepsi|sugar free drink|zero sugar', 0.4, 0, 'can', 330],
  ['energy drink|red bull', 45, 0, 'can', 250],
  ['monster|monster energy', 47, 0, 'can', 500],
  ['lucozade|sports drink|gatorade|powerade', 28, 0, 'bottle', 500],
  ['milkshake', 110, 3.5, 'regular', 400],
  ['beer|lager|pint|ale|bitter|pint of beer|ipa', 43, 0.5, 'pint', 568, { bottle: 330, can: 440, half: 284, glass: 284, schooner: 425 }],
  ['guinness|stout', 35, 0.3, 'pint', 568, { can: 440 }],
  ['cider', 45, 0, 'pint', 568, { bottle: 500, can: 440 }],
  ['wine|red wine|white wine|rose|rosé|glass of wine', 83, 0.1, 'glass (175 ml)', 175, { bottle: 750, small: 125, large: 250 }],
  ['prosecco|champagne|cava|fizz', 70, 0.1, 'glass', 125, { bottle: 750 }],
  ['vodka|gin|rum|whisky|whiskey|tequila|brandy|spirits|shot|shots', 231, 0, 'single (25 ml)', 25, { double: 50, shot: 25 }],
  ['gin and tonic|g and t|g&t|vodka and coke|rum and coke|vodka coke|vodka lemonade|jack and coke', 66, 0, 'drink', 175, { double: 200 }],
  ['cocktail|mojito|margarita|pina colada|cosmopolitan|espresso martini', 110, 0, 'cocktail', 200],
  ['mulled wine', 110, 0, 'glass', 175],
  ['baileys|irish cream', 327, 3, 'glass', 50],
];

const UNIT_GRAMS = { g: 1, gram: 1, grams: 1, gramme: 1, grammes: 1, kg: 1000, kilo: 1000, kilos: 1000, kilogram: 1000, kilograms: 1000, oz: 28.35, ounce: 28.35, ounces: 28.35, lb: 453.6, lbs: 453.6, ml: 1, millilitre: 1, millilitres: 1, milliliter: 1, milliliters: 1, l: 1000, litre: 1000, litres: 1000, liter: 1000, liters: 1000, cl: 10 };
const PORTION_WORDS = 'slices?|pieces?|bowls?|cups?|mugs?|glass(?:es)?|pints?|cans?|tins?|bottles?|bars?|squares?|handfuls?|portions?|plates?|servings?|helpings?|packets?|bags?|scoops?|spoonfuls?|spoons?|teaspoons?|tablespoons?|tbsp|tsp|rashers?|fillets?|pots?|punnets?|shots?|halves|half|knobs?|segments?|chunks?|blocks?|wedges?|sticks?|splash(?:es)?|dash(?:es)?|singles?|doubles?|fingers?|boxe?s?|tubs?|cartons?|loa(?:f|ves)|cubes?|lumps?|bunch(?:es)?|balls?|sharing bags?|sharing bars?|cobs?';
const SIZE = { large: 1.35, big: 1.35, huge: 1.7, small: 0.7, little: 0.7, mini: 0.4, medium: 1, regular: 1 };

// index: alias -> food
const INDEX = new Map();
for (const f of FOODS) for (const a of f[0].split('|')) INDEX.set(a, f);
const ALIASES = [...INDEX.keys()].sort((a, b) => b.length - a.length);
const JOINED = ALIASES.filter(a => /\s(and|with|on|in|&|n|an)\s/.test(a));

const singular = w => w.replace(/(ies)$/, 'y').replace(/(oes|ches|shes|xes)$/, m => m.slice(0, -2)).replace(/s$/, '');

export function findFood(name) {
  const t = ' ' + name.toLowerCase().replace(/[^a-z&'\- ]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  for (const a of ALIASES) if (t.includes(' ' + a + ' ')) return { food: INDEX.get(a), alias: a };
  const sing = ' ' + t.trim().split(' ').map(singular).join(' ') + ' ';
  for (const a of ALIASES) if (sing.includes(' ' + a + ' ')) return { food: INDEX.get(a), alias: a };
  return null;
}

const LEAD = /^(?:(?:i(?:'ve| have)?|we|so|just|ok|okay|well|um|uh)\s+)*(?:just\s+)?(?:(?:have\s+)?(?:ate|eaten|had|drank|drunk|consumed|finished|snacked on|munched|scoffed|grabbed)|(?:i'm|i am|am)\s+(?:eating|having|drinking)|log(?:ged)?|add(?:ed)?|track|record|note)\s+/;

export function cleanFoodText(text) {
  return numberize(String(text).toLowerCase())
    .replace(/[.!?]/g, ' ')
    .replace(LEAD, '')
    .replace(/\b(for|as)\s+(my\s+)?(breakfast|lunch|dinner|tea|supper|brunch|a snack|snack|pudding|dessert)\b/g, ' ')
    .replace(/\b(to|in(to)?|on)\s+(my\s+)?(food|calorie|calories|meal)s?\s+(log|diary|tracker|list)\b/g, ' ')
    .replace(/\b(today|this morning|this afternoon|this evening|tonight|earlier|just now|just|please|thanks|right now|now)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

export function parseFoods(text) {
  let t = cleanFoodText(text);
  for (const a of JOINED) t = t.replace(new RegExp(`\\b${a.replace(/[&]/g, '\\&')}\\b`, 'g'), a.replace(/ /g, '_'));
  const parts = [];
  t.split(/\s*,\s*|\s+(?:and|plus|&)\s+|\s+(with)\s+/).forEach((p, i, arr) => {
    if (p === 'with' || p === undefined) return;
    if (!p.trim()) return;
    parts.push({ text: p.replace(/_/g, ' ').trim(), minor: arr[i - 1] === 'with' });
  });
  const items = [], unknown = [];
  for (const part of parts) {
    const it = parseOne(part.text, part.minor);
    if (it) items.push(it); else if (part.text.length > 1 && !/^(a|an|the|some|and)$/.test(part.text)) unknown.push(part.text);
  }
  return { items, unknown };
}

const UNIT_MAP = { halves: 'half', loaves: 'loaf', tbsp: 'tablespoon', tsp: 'teaspoon', spoon: 'tablespoon', spoons: 'tablespoon', spoonful: 'tablespoon', spoonfuls: 'tablespoon', glasses: 'glass', boxes: 'box', bunches: 'bunch', splashes: 'splash', dashes: 'dash', 'sharing bags': 'sharing bag', 'sharing bars': 'sharing bar', helpings: 'portion', helping: 'portion', servings: 'portion', serving: 'portion' };
const normUnit = u => (u ? (UNIT_MAP[u] || u.replace(/s$/, '')) : null);
const GENERIC = { slice: 0.5, piece: 0.5, bowl: 1.4, plate: 1.6, cup: 1, mug: 1, glass: 1, handful: 0.5, teaspoon: 0.15, tablespoon: 0.3, packet: 1, bag: 1, pot: 1, square: 0.15, chunk: 0.2, double: 2, single: 1, half: 0.5, portion: 1 };

function plural(label, q) {
  if (q === 1 || q === 0.5 || q === 0.25) return label;
  const [head, ...rest] = label.split(' (');
  const words = head.split(' ');
  const last = words.pop();
  const pl = /(s|x|ch|sh)$/.test(last) ? last + 'es' : /[^aeiou]y$/.test(last) ? last.slice(0, -1) + 'ies' : /f$/.test(last) ? last.slice(0, -1) + 'ves' : last + 's';
  return [...words, pl].join(' ') + (rest.length ? ' (' + rest.join(' (') : '');
}

function parseOne(text, minor) {
  const SZ = '(large|big|huge|small|little|mini|medium|regular|whole)';
  const re = new RegExp(`^(?:(\\d+(?:\\.\\d+)?|an?|one|half(?:\\s+an?)?|a\\s+couple\\s+of|couple\\s+of|a\\s+few|few|some|a\\s+bit\\s+of|a\\s+little|a\\s+single|a\\s+dozen|dozen)\\s*)?(?:${SZ}\\s+)?(?:(g|grams?|grammes?|kg|kilos?|kilograms?|oz|ounces?|lbs?|ml|millilit(?:re|er)s?|l|lit(?:re|er)s?|cl|${PORTION_WORDS})\\s+(?:of\\s+)?)?(?:${SZ}\\s+)?(.*)$`);
  const m = re.exec(text.trim());
  if (!m) return null;
  let [, qtyWord, size1, unit, size2, rest] = m;
  let size = size1 || size2;
  let qty = 1, explicitQty = !!qtyWord;
  if (qtyWord) {
    const w = qtyWord.replace(/\s+/g, ' ');
    qty = /^\d/.test(w) ? Number(w) : /^half/.test(w) ? 0.5 : /couple/.test(w) ? 2 : /few/.test(w) ? 3 : /dozen/.test(w) ? 12 : 1;
    if (/^(some|a bit of|a little)$/.test(w)) explicitQty = false;
  }
  const glued = /^(\d+(?:\.\d+)?)(g|kg|ml|l|oz)\s+(?:of\s+)?(.+)$/.exec(text.trim());
  if (glued) { qty = Number(glued[1]); unit = glued[2]; rest = glued[3]; explicitQty = true; }
  rest = (rest || '').replace(/^(of|the|some)\s+/, '').trim();
  let hit = null;
  if (size && rest) { hit = findFood(size + ' ' + rest); if (hit && hit.alias.startsWith(size + ' ')) { rest = size + ' ' + rest; size = null; } else hit = null; }
  if (!hit && rest) hit = findFood(rest);
  if (!hit && unit && UNIT_GRAMS[unit] == null) { hit = findFood(unit + (rest ? ' ' + rest : '')) || findFood(unit); if (hit) { rest = unit + (rest ? ' ' + rest : ''); unit = undefined; } }
  if (!hit) return null;
  const coverage = hit.alias.length / Math.max(1, rest.replace(/\s+/g, ' ').length);
  const [, kcal100, prot100, label, grams, extra = {}] = hit.food;
  const name = hit.alias;
  let g, desc;
  if (unit && UNIT_GRAMS[unit] != null) {
    g = qty * UNIT_GRAMS[unit];
    const short = /^(ml|millil)/.test(unit) ? 'ml' : /^(l|lit)/.test(unit) ? 'l' : unit === 'cl' ? 'cl' : /^(kg|kilo)/.test(unit) ? 'kg' : /^(oz|ounce)/.test(unit) ? 'oz' : /^lb/.test(unit) ? 'lb' : 'g';
    desc = `${fmtQ(qty, true)} ${short} ${name}`;
  } else {
    const key = normUnit(unit);
    let per = grams, unitLabel = label, self = true;
    if (qty === 0.5 && !key && extra.half != null) { qty = 1; per = extra.half; unitLabel = 'half'; self = false; }
    else if (size === 'whole' && extra.whole != null) { per = extra.whole; unitLabel = 'whole'; size = null; self = false; }
    else if (key && extra[key] != null) { per = extra[key]; unitLabel = key; self = false; }
    else if (!key && size && extra[size] != null) { per = extra[size]; unitLabel = hit.food[0].split('|')[0] === name ? name : label.replace(/^(medium|regular)\s+/, ''); self = true; }
    else if (minor && !explicitQty && !key && extra.minor != null) { per = extra.minor; unitLabel = 'splash'; self = false; }
    else if (key && !label.includes(key)) { per = grams * (GENERIC[key] ?? 1); unitLabel = key; self = false; }
    if (size && SIZE[size] && (key || extra[size] == null)) per *= SIZE[size];
    g = qty * per;
    const lbl = unitLabel.replace(/^(medium|regular)\s+/, '');
    const sz = size && size !== 'whole' ? size + ' ' : '';
    const sing = singularName(name);
    const lblWord = lbl.split(' (')[0].split(' ').pop().replace(/s$/, '');
    if (unitLabel === 'half') desc = `half a ${sing}`;
    else if (unitLabel === 'whole') desc = `a whole ${name}`;
    else if (['double', 'single'].includes(unitLabel)) desc = `${fmtQ(qty)} ${plural(unitLabel, qty)} ${name}`;
    else if (self && sing.includes(lblWord)) desc = `${fmtQ(qty)} ${sz}${plural(sing.length >= lbl.length ? sing : lbl, qty)}`;
    else if (self && lbl.includes(sing)) desc = `${fmtQ(qty)} ${sz}${plural(lbl, qty)}`;
    else desc = `${fmtQ(qty)} ${sz}${plural(lbl, qty)} of ${name}`;
  }
  const kcal = Math.round(g * kcal100 / 100);
  const protein = Math.round(g * prot100 / 10) / 10;
  desc = desc.replace(/\s+/g, ' ').trim().replace(/\b(a) ([aeiou])/gi, '$1n $2');
  return { name: cap1(name), desc, grams: Math.round(g), kcal, protein, uncertain: coverage < 0.6 };
}

function singularName(n) {
  if (/(ss|us|is)$/.test(n) || !/s$/.test(n)) return n;
  if (/ies$/.test(n)) return n.slice(0, -3) + 'y';
  if (/(ches|shes|xes|oes)$/.test(n)) return n.slice(0, -2);
  return n.slice(0, -1);
}

const fmtQ = (q, raw) => (!raw && q === 0.5 ? 'half a' : !raw && q === 0.25 ? 'a quarter of a' : !raw && q === 1 ? 'a' : Number.isInteger(q) ? String(q) : String(Math.round(q * 10) / 10));
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);

export function looksLikeFood(text) {
  const t = cleanFoodText(text);
  return !!findFood(t);
}
