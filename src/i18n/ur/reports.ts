/** Urdu translations: reports. Keys are the exact English source strings. */
export const reports: Record<string, string> = {
  // Page
  "No reports available": "کوئی رپورٹ دستیاب نہیں",
  "Your role doesn't include any reports.": "آپ کے کردار میں کوئی رپورٹ شامل نہیں۔",
  "Operational reports from your sales, stock and subledgers. Figures are management numbers, not audited accounts.": "آپ کی فروخت، اسٹاک اور کھاتوں سے بنی رپورٹس۔ یہ انتظامی اعداد و شمار ہیں، آڈٹ شدہ حسابات نہیں۔",
  "Daily trend": "روزانہ رجحان",
  "Nothing to show": "دکھانے کو کچھ نہیں",
  "No data for this period. Try a wider date range.": "اس مدت کا کوئی ڈیٹا نہیں۔ زیادہ لمبی مدت منتخب کریں۔",
  "No data yet.": "ابھی کوئی ڈیٹا نہیں۔",
  "Total ({n})": "کل ({n})",
  "Report not found.": "رپورٹ نہیں ملی۔",

  // Groups
  "Customers & suppliers": "گاہک اور سپلائرز",
  "Money": "رقم",

  // Profit
  "Profit": "منافع",
  "Revenue (ex tax), cost of goods sold at weighted average cost, and gross profit for completed sales in the period, net of returns.": "اس مدت کی مکمل فروخت کی آمدنی (ٹیکس کے بغیر)، اوسط لاگت پر بیچے گئے مال کی لاگت، اور مجموعی منافع، واپسی منہا کر کے۔",
  "Group by": "گروپ بندی",
  "Branch": "برانچ",
  "Revenue ex tax": "آمدنی (ٹیکس کے بغیر)",
  "COGS": "بیچے گئے مال کی لاگت",
  "Gross profit": "مجموعی منافع",
  "Margin": "مارجن",
  "No brand": "بغیر برانڈ",

  // Returns
  "Customer returns recorded in the period, with how much was refunded and how much was credited to the customer's account.": "اس مدت میں درج گاہکوں کی واپسی، کتنی رقم واپس کی گئی اور کتنی گاہک کے کھاتے میں جمع ہوئی۔",

  // Dead stock
  "Dead stock": "ڈیڈ اسٹاک",
  "Products with stock on hand that have neither sold nor been restocked within the chosen window. Value is at weighted average cost.": "وہ پروڈکٹس جن کا اسٹاک موجود ہے مگر منتخب مدت میں نہ بکیں اور نہ نیا مال آیا۔ مالیت اوسط لاگت پر ہے۔",
  "No movement for": "کوئی حرکت نہیں",
  "30 days": "30 دن",
  "90 days": "90 دن",
  "180 days": "180 دن",
  "1 year": "1 سال",
  "Last sold": "آخری فروخت",
  "Last received": "آخری بار موصول",

  // Reorder
  "Reorder": "دوبارہ آرڈر",
  "Products at or below their minimum stock, with a suggested order quantity (up to max stock, or 2 × minimum when no max is set) and 30-day sales.": "وہ پروڈکٹس جو کم از کم اسٹاک پر یا اس سے نیچے ہیں، تجویز کردہ آرڈر تعداد (زیادہ سے زیادہ اسٹاک تک، یا اگر زیادہ سے زیادہ مقرر نہ ہو تو کم از کم کا 2 گنا) اور 30 دن کی فروخت کے ساتھ۔",
  "Min": "کم از کم",
  "Sold (30d)": "فروخت (30 دن)",
  "Suggested order": "تجویز کردہ آرڈر",

  // Stock-outs
  "Stock-outs": "اسٹاک ختم ہونا",
  "How many times each product's stock reached zero or below in the period — a signal to raise its minimum stock.": "اس مدت میں ہر پروڈکٹ کا اسٹاک کتنی بار صفر یا اس سے نیچے گیا — اشارہ کہ اس کا کم از کم اسٹاک بڑھائیں۔",
  "Times out of stock": "کتنی بار اسٹاک ختم ہوا",

  // Valuation
  "Valuation": "مالیت",
  "Current stock value per warehouse at weighted average cost, and at retail price for comparison. Negative stock counts as zero.": "ہر گودام میں موجودہ اسٹاک کی مالیت اوسط لاگت پر، اور موازنے کے لیے ریٹیل قیمت پر۔ منفی اسٹاک صفر شمار ہوتا ہے۔",
  "Products in stock": "اسٹاک میں پروڈکٹس",
  "Value at retail": "ریٹیل قیمت پر مالیت",

  // Stock age
  "Stock age": "اسٹاک کی عمر",
  "Current stock value bucketed by days since each product was last received. Old stock ties up cash.": "موجودہ اسٹاک کی مالیت، اس حساب سے کہ ہر پروڈکٹ آخری بار کتنے دن پہلے موصول ہوئی۔ پرانا اسٹاک پیسہ روکے رکھتا ہے۔",
  "Since last received": "آخری بار موصول ہونے سے",
  "0–30 days": "0–30 دن",
  "31–90 days": "31–90 دن",
  "91–180 days": "91–180 دن",
  "180+ days": "180+ دن",

  // Receivables / payables
  "Receivables": "گاہکوں کا بقایا",
  "What customers owe, aged by how long each unpaid amount has been open (payments settle the oldest charges first).": "گاہکوں کے ذمے بقایا، اس حساب سے کہ ہر غیر ادا شدہ رقم کتنی پرانی ہے (ادائیگی پہلے سب سے پرانی رقم چکاتی ہے)۔",
  "31–60": "31–60",
  "61–90": "61–90",
  "90+": "90+",
  "Total owed": "کل بقایا",
  "Oldest unpaid": "سب سے پرانا غیر ادا شدہ",
  "Payables": "سپلائرز کا بقایا",
  "What you owe suppliers, aged by how long each unpaid delivery has been open.": "سپلائرز کو آپ کا بقایا، اس حساب سے کہ ہر غیر ادا شدہ ڈیلیوری کتنی پرانی ہے۔",

  // Supplier purchases
  "Supplier purchases": "سپلائر سے خریداری",
  "Goods received, returned and paid per supplier in the period, with each supplier's current balance.": "اس مدت میں ہر سپلائر سے موصول، واپس اور ادا شدہ مال، ہر سپلائر کے موجودہ بقایا کے ساتھ۔",
  "Deliveries": "ڈیلیوریاں",
  "Balance now": "موجودہ بقایا",

  // Cost increases
  "Cost increases": "لاگت میں اضافہ",
  "Products whose latest purchase cost from a supplier is higher than the previous delivery. Check your selling prices.": "وہ پروڈکٹس جن کی کسی سپلائر سے تازہ خریداری لاگت پچھلی ڈیلیوری سے زیادہ ہے۔ اپنی فروخت کی قیمتیں چیک کریں۔",
  "Previous cost": "پچھلی لاگت",
  "Latest cost": "تازہ لاگت",
  "Change": "تبدیلی",

  // Payments
  "Payments by method": "ادائیگی کے طریقے کے لحاظ سے",
  "Money in (taken at sale and collected from customers) and out (paid to suppliers, refunded) per payment method in the period.": "اس مدت میں ہر ادائیگی کے طریقے سے آنے والی رقم (فروخت پر لی گئی اور گاہکوں سے وصول) اور جانے والی رقم (سپلائرز کو ادا، ریفنڈ)۔",
  "Taken at sale": "فروخت پر لی گئی",
  "Collected": "وصول کی گئی",
  "Paid to suppliers": "سپلائرز کو ادا",

  // Expenses
  "Shop running costs recorded in the period (rent, salaries, utilities…), by category.": "اس مدت میں درج دکان کے چلانے کے خرچ (کرایہ، تنخواہیں، بل…)، کیٹیگری کے لحاظ سے۔",
  "Entries": "اندراجات",

  // Everyday wording used in the shop screens.
  "Your role can't see reports. Ask the shop owner.": "آپ کو رپورٹس دیکھنے کی اجازت نہیں۔ دکان کے مالک سے کہیں۔",
  "See how your shop is doing. These numbers help you run the shop. They are not official accounts.": "دیکھیں آپ کی دکان کیسی چل رہی ہے۔ یہ اعداد دکان چلانے میں مدد دیتے ہیں، سرکاری حسابات نہیں ہیں۔",
  "Day by day": "ہر دن کا حساب",
  "Nothing in these dates. Try more days.": "ان تاریخوں میں کچھ نہیں ملا۔ زیادہ دن چنیں۔",
  "What you earned on sales after the cost of the items. Returns are taken off and tax is not counted.": "سامان کی خرید قیمت نکال کر فروخت پر کتنے کمائے۔ واپسیاں نکال دی جاتی ہیں اور ٹیکس نہیں گنا جاتا۔",
  "Show by": "کس حساب سے دکھائیں",
  "Sales (without tax)": "فروخت (ٹیکس کے بغیر)",
  "Cost of items": "سامان کی خرید قیمت",
  "Profit %": "منافع %",
  "Items customers brought back, how much cash you gave back, and how much went into their account.": "گاہکوں نے جو سامان واپس کیا، کتنے نقد پیسے واپس دیے اور کتنے ان کے کھاتے میں ڈالے۔",
  "Items that aren't selling": "جو سامان بک نہیں رہا",
  "Items in stock that haven't sold or been restocked for a while. Your money is stuck in them.": "وہ سامان جو اسٹاک میں ہے مگر کچھ عرصے سے نہ بکا نہ مزید آیا۔ آپ کے پیسے اس میں رکے ہوئے ہیں۔",
  "No sale or new stock for": "کتنے دن سے نہ بکا نہ نیا آیا",
  "Last stock received": "آخری بار سامان آیا",
  "What to reorder": "کون سا سامان پھر منگوائیں",
  "Items at or below their minimum stock, with how many to order and how many sold in 30 days.": "کم از کم حد پر یا اس سے کم اسٹاک والا سامان، کتنے منگوائیں اور 30 دن میں کتنے بکے۔",
  "Minimum": "کم از کم",
  "Sold in 30 days": "30 دن میں بکے",
  "Order this many": "اتنے منگوائیں",
  "Items that ran out": "جو سامان ختم ہو گیا",
  "How often each item ran out in this period. If it runs out a lot, raise its minimum stock.": "ان دنوں میں ہر سامان کتنی بار ختم ہوا۔ بار بار ختم ہو تو اس کی کم از کم حد بڑھا دیں۔",
  "Times it ran out": "کتنی بار ختم ہوا",
  "Stock value": "اسٹاک کی قیمت",
  "What your stock is worth in each store or godown, at cost and at selling price.": "ہر اسٹور یا گودام میں سامان کی قیمت، خرید قیمت اور بیچنے کی قیمت پر۔",
  "Items in stock": "اسٹاک میں سامان",
  "Value at selling price": "بیچنے کی قیمت پر کل رقم",
  "How old your stock is": "آپ کا اسٹاک کتنا پرانا ہے",
  "Stock value grouped by how long ago each item last came in. Old stock holds up your money.": "سامان آخری بار کب آیا، اس حساب سے اسٹاک کی قیمت۔ پرانے اسٹاک میں آپ کے پیسے رکے رہتے ہیں۔",
  "Last came in": "آخری بار کب آیا",
  "Who owes you and for how long": "کس پر کتنے دن سے ادھار ہے",
  "Udhaar each customer owes, split by how long it has been unpaid. Payments clear the oldest udhaar first.": "ہر گاہک کا ادھار، کتنے دن سے باقی ہے اس حساب سے۔ ادائیگی پہلے سب سے پرانا ادھار چکاتی ہے۔",
  "31–60 days": "31–60 دن",
  "61–90 days": "61–90 دن",
  "Over 90 days": "90 دن سے زیادہ",
  "Unpaid since": "کب سے باقی ہے",
  "What you owe suppliers": "سپلائروں کو کتنے پیسے دینے ہیں",
  "Money you owe each supplier, split by how long each delivery has been unpaid.": "ہر سپلائر کے پیسے، کتنے دن سے سامان کی ادائیگی باقی ہے اس حساب سے۔",
  "Buying from suppliers": "سپلائروں سے خریداری",
  "What you bought, returned and paid to each supplier in this period, and the balance now.": "ان دنوں میں ہر سپلائر سے کیا خریدا، کیا واپس کیا، کتنے پیسے دیے اور اب کتنے باقی ہیں۔",
  "Owed now": "اب دینے ہیں",
  "Price increases": "بڑھی ہوئی قیمتیں",
  "Items that cost you more than last time from a supplier. Check your selling prices.": "سپلائر سے وہ سامان جو پچھلی بار سے مہنگا ملا۔ اپنی بیچنے کی قیمتیں دیکھ لیں۔",
  "Old cost": "پرانے خرید ریٹ",
  "New cost": "نئے خرید ریٹ",
  "Up by": "کتنے بڑھے",
  "Payments received": "وصول کی ہوئی ادائیگیاں",
  "Money you took in, and paid out, for each way to pay in this period.": "ان دنوں میں ہر طریقے سے کتنے پیسے لیے اور کتنے دیے۔",
  "Paid at sale": "فروخت پر لیے",
  "Udhaar collected": "وصول کیا ادھار",
  "Shop costs in this period, like rent and salaries, by type.": "ان دنوں کے دکان کے خرچ، جیسے کرایہ اور تنخواہیں، قسم کے حساب سے۔",
  "Times": "کتنی بار",
};
