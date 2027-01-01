/**
 * Companies and readers use different words for the same figure. Each line turns a set of
 * phrases into one shared word, so "PAT", "net profit" and "Net Income" can meet.
 * The order matters: longer and more exact phrases come first.
 */
const SAME: [RegExp, string | ((found: string) => string)][] = [
  [/\b(last|trailing|previous) (twelve|12) months\b|\bttm\b/g, 'ltm'],
  [/\b((head ?count|employees?|staff|people|workforce) )?(attrition|employee turnover|staff turnover)( rate)?\b/g, ' attrition '],
  [/\brevenues? (share|mix|contribution|split)\b|\b(share|mix|contribution) (of|to) (the )?(total )?revenues?\b/g, ' revenue mix '],
  [/\b(current|full|whole|entire) (quarter|year|period)\b|\bu\.?s\.? gaap\b/g, ' '],
  [/\b(contributions?|proportion)\b/g, ' mix '],
  [/\btop (\d+)\b/g, ' top$1 '],
  [/\bnet new (bookings?|deal wins?|tcv)\b/g, ' bookings '],
  [/\bsales and support\b/g, ' salesstaff '],
  [/\bcosts? of (sales|revenues?|goods sold)\b|\bdirect costs?\b/g, ' costofsales '],
  [/\b(earnings?|net income|net earnings|income|profit)( \(loss\))? (attributable to [\w ]+ )?per (equity |common |ordinary |diluted |basic )*share\b|\beps\b/g, ' eps '],
  [/\bdividends?( declared| paid)? per (equity |common |ordinary )?share\b/g, ' dividend '],
  [/\bfree cash ?flows?\b|\bfcf\b/g, ' fcf '],
  [/\bnet (\(?(decrease|increase|change)\)?[ /]*(or )?)+(in|of) cash( (and|&) (cash )?equivalents)?\b/g, ' cashchange '],
  [/\b(net )?(operating cash ?flows?|cash (flows? )?(from|generated from|provided by) (operations|operating activities))\b|\bocf\b/g, ' ocf '],
  [/\bcash (and|&) (cash )?equivalents\b/g, ' cash '],
  [/\bother comprehensive (income|loss)\b/g, ' oci '],
  [/\btotal comprehensive (income|loss)\b/g, ' tci '],
  [/\b(profit|income|earnings|loss)( \(loss\))?( before)( [\w]+){0,3} (income )?tax(es)?\b|\bpbt\b/g, ' pbt '],
  [/\bprofit after tax\b|\bpat\b|\bnet (profits?|income|earnings|loss)\b|\bnet ni\b|\bbottom ?line\b|\bprofit( \(loss\))? for the (period|quarter|year)(\/? ?(period|quarter|year))?\b|\bprofits?$/g, ' netprofit '],
  [/\bgross (profits?|margins?)\b/g, (m) => (/margin/.test(m) ? ' grossprofit margin ' : ' grossprofit ')],
  [/\b(operating|ebit) margins?\b/g, ' ebit margin '],
  [/\b((income|profit|earnings)( \(loss\))? from operations|operating (profits?|income|loss(es)?)|earnings before interest and tax(es)?|ebit)\b/g, ' ebit '],
  [/\bother income\b/g, ' otherincome '],
  [/\btotal income\b/g, ' totalincome '],
  [/\bannual(ized)? recurring revenues?\b|\barr\b/g, ' arr '],
  [/\brevenues? from operations\b|\btotal (net )?revenues?\b|\bnet revenues?\b|\brevenues?\b|\bturnover\b|\b(net |total )?sales\b|\btop ?line\b/g, ' revenue '],
  [/\bhead ?count\b|\b(total )?(people|employee|staff) (count|strength)\b|\b(total )?number of (people|employees|staff)\b|\bhow many (people|employees|staff)\b|\bworkforce\b|\btotal (employees|people|staff)\b/g, ' headcount '],
  [/\bemployee (benefits?|costs?)( expenses?)?\b|\bstaff costs?\b|\bpersonnel costs?\b/g, ' employeecost '],
  [/\btcv\b|\btotal contract value\b|\b(new )?deal wins?\b|\bbookings?\b|\border (book|inflows?|intake)\b/g, ' bookings '],
  [/\bdays sales outstanding\b|\bdso\b/g, ' dso '],
  [/\breturn on invested capital\b/g, ' roic '],
  [/\breturn on equity\b/g, ' roe '],
  [/\bdepreciation( (and|&) amorti[sz]ation)?( expenses?)?\b/g, ' depreciation '],
  [/\b(income )?tax (expenses?|charges?)\b|\bprovision for (income )?tax(es)?\b|\btaxes\b/g, ' tax '],
  [/\bnet (debts?|borrowings?)\b/g, ' netdebt '],
  [/\bnet cash\b(?! *(used|provided|generated|from|in|flows?|inflow|outflow|and))/g, ' netcash '],
  [/\bgross cash\b/g, ' grosscash '],
  [/\bnet ?worth\b/g, ' networth '],
  [/\bborrowings?\b|\bdebts?\b|\bloans?\b/g, ' debt '],
  [/\br ?(&|and) ?d\b|\bresearch (&|and) development\b/g, ' rnd '],
  [/\bsg ?(&|and) ?a\b|\bselling,? general (&|and) administrative( expenses?)?\b/g, ' sga '],
  [/\bguidance\b|\boutlook\b|\bforecasts?\b/g, ' guidance '],
  [/\bfemales?\b|\bwoman\b/g, ' women '],
  [/\bunited states\b|\bu\.?s\.?a\b|\bu\.s\.(?=\s|$)/g, ' usa '],
  [/\bchief financial officer\b/g, ' cfo '],
  [/\bchief executive( officer)?\b/g, ' ceo '],
  [/\bartificial intelligence\b/g, ' ai '],
];

const STOP = new Set(
  `a an the of in on for to at by with from and or is are was were be been being it its this that these those their there
  what whats which who whom when where why how much many did does do done has have had can could would should will may
  me my i we our us you your please tell show give find get list explain describe say says said about any some all as per
  report reported reports reporting announce announced declared declare state stated mention mentioned given provide provided
  figure figures number amount value total overall company companys group quarter quarters quarterly year years yearly annual month months
  ended ending end period periods fy cy q1 q2 q3 q4 h1 h2 latest recent most last previous prior first second third fourth
  than then compared compare comparison versus vs against between into over during across within up down
  grow grew growth growing increase increased decrease decreased change changed changes changing rise rose fall fell drop dropped
  trend trends trended trending yoy qoq sequential sequentially percent percentage pct s t
  consolidated standalone usd inr dollars dollar rupees rupee crore crores million millions billion lakh cr mn bn rs
  note refer unaudited audited net january february march april may june july august september october november december
  jan feb mar apr jun jul aug sep sept oct nov dec including which summarize summarise brief overview think know want need happen calculate compute high low per each every both only just also now today top main key biggest
  trended tell see move moved moving shift shifted go gone went make made money business come came stand stood perform performed performance doing look like`
    .split(/\s+/)
    .filter(Boolean),
);

/** Figures people ask for by name. A question with two of them is answered in two parts. */
export const FIGURES = new Set(
  'eps dividend fcf ocf cash oci tci pbt netprofit grossprofit ebit ebitda otherincome totalincome arr revenue headcount employeecost bookings dso roic roe depreciation tax debt rnd sga attrition costofsales booking netcash netdebt grosscash'.split(' '),
);

/** Words that head a table without saying what is in it. */
const PLAIN = new Set(
  `statement statements result results financial financials particulars details consolidated condensed summary highlight highlights segment
  segments segmentwise wise metric metrics information data income position performance limited ltd inc corporation ind ifrs reporting excerpt
  exhibit table schedule appendix annexure overall earning earnings operations operation comprehensive subsidiaries
  asset assets liability liabilities operating activity activities expense expenses adjustment adjustments cost costs flow flows supplemental reconciliation
  breakup breakdown analysis key ltm unaudited subject page share shares equity face owners attributable`.split(/\s+/).flatMap((w) => [w, stem(w)]),
);

function stem(word: string): string {
  if (word.length <= 3) return word;
  return word
    .replace(/ies$/, 'y')
    .replace(/(ss|us|is)$/, '$1~')
    .replace(/s$/, '')
    .replace(/~$/, '')
    .replace(/(ing|ed)$/, (m, _g, at: number) => (at >= 4 ? '' : m));
}

/** The meaningful words of a text, with synonyms made equal. */
export function terms(text: string): string[] {
  let t = ` ${text
    .toLowerCase()
    .replace(/[’']s\b/g, '')
    .replace(/[’']/g, '')
    .replace(/\((refer )?note[^)]*\)|\/? ?\((loss|losses|decrease|expense|credit|charge|benefit)\)/g, ' ')
    .replace(/[*#^†]/g, ' ')
    .replace(/[-–—/]/g, ' ')
    .replace(/\s+/g, ' ')} `;
  // "profits?$" and similar rules look at the end of the text.
  t = t.trimEnd();
  for (const [pattern, word] of SAME) t = typeof word === 'string' ? t.replace(pattern, word) : t.replace(pattern, word);
  return [
    ...new Set(
      t
        .replace(/[^a-z0-9&₹$%.+]/g, ' ')
        .split(/\s+/)
        .map((w) => w.replace(/^[.&+$₹]+|[.&+%]+$/g, ''))
        .filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w) && !/^[a-z]$/.test(w))
        .map(stem),
    ),
  ];
}

export const isPlain = (term: string) => PLAIN.has(term);

const SUFFIX = /\b(limited|ltd|incorporated|inc|corporation|corp|company|co|plc|holdings?|group|the|n\.?v|and subsidiaries)\b\.?/g;

export const companyKey = (name: string) =>
  name
    .toLowerCase()
    .replace(SUFFIX, ' ')
    .replace(/[^a-z0-9]/g, '');

/** "AcmeTech" and "Acme Technologies Limited" are one company. */
export function sameCompany(a: string, b: string): boolean {
  const [x, y] = [companyKey(a), companyKey(b)].sort((p, q) => p.length - q.length);
  return x.length >= 4 ? y.startsWith(x) : x === y;
}

/** Drops a company's own name, also from the front of its products: "AcmeSoftware" becomes "software". */
export function withoutName(list: string[], own: Set<string>): string[] {
  const names = [...own].filter((n) => n.length >= 3).sort((a, b) => b.length - a.length);
  const out = list.flatMap((term) => {
    if (own.has(term)) return [];
    const front = names.find((n) => term.startsWith(n) && term.length - n.length >= 4);
    return [front ? term.slice(front.length) : term];
  });
  return [...new Set(out)];
}

/** The words of a company's own name, which say nothing about which figure is meant. */
export function companyTerms(names: string[]): Set<string> {
  const out = new Set<string>();
  for (const name of names) {
    for (const word of name.toLowerCase().replace(SUFFIX, ' ').split(/[^a-z0-9]+/)) if (word.length > 1) out.add(stem(word));
    if (companyKey(name)) out.add(stem(companyKey(name)));
  }
  return out;
}
