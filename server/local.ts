// Server only. Sparse lexical features remain available when one side is still awaiting AI.
// The word lists are weak English-language priors. A missing match carries no evidence.
const words = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKC')
    .match(/[\p{L}\p{N}]+/gu) ?? []
const stop = new Set(
  words(`a an about after all also am and any are as at back be been before being both but by
can could d did do does doing don down each even few for from get got had has have he her here hers him his
how i if in into is it its just ll m me might more most my myself never no nor not of off on once only or
other our out own re s said same she should so some still such t than that the their them then there these
they this those through to too up us ve very was we were what when where which while who why will with would you your`),
)

const subjectGroups = [
  /^(aircraft|airplane|airport|aviation|cockpit|flight|flew|fly|flying|hangar|pilot|plane|runway|takeoff|tower|wing)s?$/,
  /^(apartment|bedroom|ceiling|couch|door|floor|furniture|home|house|kitchen|porch|roof|room|window)s?$/,
  /^(beach|boat|coast|fish|harbor|ocean|sail|sea|shell|shore|surf|tide|wave)s?$/,
  /^(bike|bus|car|drive|drove|highway|platform|railway|ride|road|station|street|ticket|traffic|train|tram)s?$/,
  /^(boss|business|career|client|company|customer|deadline|desk|email|job|meeting|office|project|salary|startup|work)s?$/,
  /^(art|artist|author|book|chapter|ink|journal|letter|line|novel|page|paper|pen|poem|poetry|read|reading|sentence|stor(y|ies)|word|write|writing|wrote)s?$/,
  /^(brother|child|children|dad|daughter|family|father|grandma|grandfather|grandmother|kid|mom|mother|parent|sister|son)s?$/,
  /^(bird|bloom|branch|cloud|field|flower|forest|garden|grass|hill|lake|leaves|mountain|rain|river|sky|snow|sun|tree|wind|wood)s?$/,
  /^(bread|breakfast|coffee|cook|cup|dinner|eat|food|fruit|lunch|meal|plate|restaurant|table|tea)s?$/,
  /^(build|building|built|circuit|code|engine|fix|machine|motor|repair|robot|screw|tool|wire|workshop)s?$/,
]
const themeGroups = [
  /^(again|always|daily|each|every|habit|habits|routine|ritual|still|usually)$/,
  /^(ago|childhood|forgot|forget|memories|memory|once|old|past|photo|remember|remembered|yesterday|younger)$/,
  /^(after|away|dead|died|empty|gone|goodbye|last|leave|left|longer|lost|miss|missed|missing|moved|sold)$/,
  /^(alone|apart|distance|far|lonely|nobody|silence|silent|solitude|stranger|strangers)$/,
  /^(belong|belonging|friend|friends|held|hold|hug|kind|kiss|love|loved|together|touch|we|welcome)$/,
  /^(became|begin|change|changed|changing|different|first|grow|grew|new|start|started|tomorrow|turn|turned)$/,
  /^(almost|dream|enough|fail|failed|failure|goal|hope|learn|practice|success|succeed|tried|try|trying|want|wanted|win)$/,
  /^(answer|believe|doubt|guess|know|maybe|perhaps|question|sure|uncertain|understand|wonder|wondered)$/,
  /^(clock|early|end|hours?|late|minutes?|months?|seconds?|time|wait|waited|waiting|weeks?|years?)$/,
]
export const tones = [
  'tender',
  'wistful',
  'playful',
  'dry',
  'uneasy',
  'angry',
  'sad',
  'hopeful',
  'awed',
  'quiet',
  'curious',
] as const
const toneGroups = [
  /^(gentle|held|hug|kind|kiss|love|loved|soft|tender|warm)$/,
  /^(ago|childhood|miss|missed|missing|once|remember|remembered|wish)$/,
  /^(fun|funny|grin|grinned|joke|laugh|laughed|laughing|smile|smiled)$/,
  /^(absurd|apparently|ironic|ridiculous)$/,
  /^(afraid|anxious|fear|nervous|scared|shaking|worry|worried)$/,
  /^(angry|annoyed|furious|hate|mad|rage|yell)$/,
  /^(cried|cry|dead|died|grief|hurt|lonely|loss|sad|tears)$/,
  /^(better|excited|glad|happy|hope|hopeful|joy|relief|thrilled)$/,
  /^(amazing|astonished|awe|beautiful|incredible|magic|stunned)$/,
  /^(calm|peace|peaceful|quiet|quietly|silence|silent|stillness)$/,
  /^(curious|imagine|question|wonder|wondered|why)$/,
]

function flags(tokens: Set<string>, groups: RegExp[]) {
  return groups.flatMap((re, i) => {
    for (const word of tokens) if (re.test(word)) return [i]
    return []
  })
}

function rhythm(text: string, tokens: string[]) {
  const count = Math.max(1, tokens.length)
  const sentenceLengths = text
    .split(/[.!?…！？。]+/u)
    .map((s) => words(s).length)
    .filter(Boolean)
  const sentences = Math.max(1, sentenceLengths.length)
  const mean = count / sentences
  const spread = Math.sqrt(sentenceLengths.reduce((sum, n) => sum + (n - mean) ** 2, 0) / sentences)
  const density = (re: RegExp, scale: number) =>
    Math.min(1, ((text.match(re)?.length ?? 0) * scale) / count)
  return [
    Math.min(1, Math.log1p(mean) / Math.log(36)),
    Math.min(1, spread / mean),
    sentenceLengths.filter((n) => n < 6).length / sentences,
    density(/\n/g, 10),
    density(/[,;:—]/g, 10),
    density(/[?!]/g, 20),
    density(/["“”«»]/g, 10),
    density(/\b(?:i|my|me|we|our)\b/gi, 8),
    density(/\b(?:you|your)\b/gi, 10),
  ]
}

export function features(text: string) {
  const tokens = words(text)
  const distinct = new Set(tokens)
  const terms = new Map<string, number>()
  for (const word of tokens) {
    if (word.length < 2 || word.length > 48 || stop.has(word)) continue
    const term = word.length > 5 ? word.replace(/(?:ing|ed|(?<!s)s)$/u, '') : word
    terms.set(term, (terms.get(term) ?? 0) + 1)
  }
  return {
    words: tokens.length,
    terms: [...terms].sort((a, b) => b[1] - a[1]).slice(0, 256),
    topics: flags(distinct, subjectGroups),
    motifs: flags(distinct, themeGroups),
    tones: flags(distinct, toneGroups).map((i) => tones[i]!),
    rhythm: rhythm(text, tokens),
  }
}
