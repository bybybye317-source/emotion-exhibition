// Authored exhibition associations: these are artistic choices, not therapeutic or psychological claims.
export const CHANNELS = Object.freeze([
  {key:'orange', label:'香橙', color:'#d9b85b', family:'柑橘调', character:'明亮 · 甜润 · 果皮', story:'以明亮的甜橙描绘向外展开的快乐。'},
  {key:'ylang', label:'依兰', color:'#dbc7a1', family:'花香调', character:'浓郁 · 柔软 · 甜暖', story:'以浓郁暖花香保留情绪中的丰盈与张力。'},
  {key:'lavender', label:'薰衣草', color:'#afa1ce', family:'花草调', character:'干燥 · 花草 · 绵长', story:'以绵长的花草气息表达放慢的时间。'},
  {key:'mint', label:'薄荷', color:'#87aa8c', family:'清凉调', character:'清凉 · 锐利 · 透亮', story:'以锐利清凉描绘警觉、变化与突变。'},
  {key:'cedar', label:'雪松', color:'#bf9673', family:'木质调', character:'干燥 · 直立 · 深沉', story:'用干燥木质为强烈或低沉的情绪建立重量。'},
  {key:'whitetea', label:'白茶', color:'#94936c', family:'茶香调', character:'轻盈 · 清淡 · 留白', story:'以清淡茶香表达疏离、克制与空白。'},
  {key:'lemon', label:'柠檬', color:'#adb7c9', family:'柑橘调', character:'明亮 · 酸锐 · 清新', story:'以酸锐柑橘描绘突然展开的惊讶。'},
  {key:'gardenia', label:'栀子花', color:'#c77f6d', family:'白花调', character:'柔白 · 圆润 · 花瓣', story:'以白花层次保留柔软与含蓄的余韵。'},
].map(Object.freeze));
export const EMOTIONS = Object.freeze(['happiness', 'neutral', 'sadness', 'surprise', 'anger', 'fear', 'disgust', 'contempt']);
export const EMOTION_LABELS = Object.freeze({happiness: '快乐', neutral: '中性', sadness: '悲伤', surprise: '惊讶', anger: '愤怒', fear: '恐惧', disgust: '厌恶', contempt: '轻蔑'});
export const PHASE_DURATIONS = Object.freeze({mixing: 5000, releasing: 4000, purging: 3000, waiting: 1000});
// These are authored ON-time ratios, not measured fluid volumes or scent intensity.
export const SCENT_PROFILES = Object.freeze({
  happiness: Object.freeze([55,20,0,0,0,0,15,10]),
  neutral: Object.freeze([10,0,20,0,25,45,0,0]),
  sadness: Object.freeze([0,0,45,0,20,25,0,10]),
  surprise: Object.freeze([20,0,0,10,0,0,70,0]),
  anger: Object.freeze([25,10,0,10,55,0,0,0]),
  fear: Object.freeze([0,0,0,20,30,50,0,0]),
  disgust: Object.freeze([0,0,0,25,40,0,35,0]),
  contempt: Object.freeze([0,0,0,0,60,35,0,5]),
});

function weights(values) {
  const safe = values.map(value => Number.isFinite(value) ? Math.max(0, value) : 0);
  const maximum = Math.max(...safe);
  if (!maximum) return null;
  const scaled = safe.map(value => value / maximum);
  const total = scaled.reduce((sum, value) => sum + value, 0);
  return scaled.map(value => value / total);
}

// Largest remainders keep both the displayed recipe and its explanation additive.
function apportion(values, total) {
  const normalized = weights(values);
  if (!normalized) return values.map(() => 0);
  const exact = normalized.map(value => value * total);
  const integers = exact.map(Math.floor);
  const remaining = total - integers.reduce((sum, value) => sum + value, 0);
  const order = exact.map((value, index) => ({index, remainder: value - integers[index]}))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (let i = 0; i < remaining; i++) integers[order[i].index]++;
  return integers;
}

function emotionDistribution(scores) {
  const values = EMOTIONS.map(key => scores?.[key]);
  if (!weights(values)) return null;
  // A stable nine-decimal representation avoids meaningless source drift on repeated normalization.
  return apportion(values, 1e9).map(value => value / 1e9);
}

function rawIngredients(distribution) {
  return CHANNELS.map((_, index) => distribution.reduce((sum, weight, emotionIndex) =>
    sum + weight * SCENT_PROFILES[EMOTIONS[emotionIndex]][index], 0));
}

function makeRecipe(integers, distribution, manualDominant = null) {
  return {
    code: `SC-${integers.map(value => String(value).padStart(2, '0')).join('-')}`,
    percentages: Object.fromEntries(CHANNELS.map(({key}, index) => [key, integers[index]])),
    dominant: distribution ? EMOTIONS[distribution.indexOf(Math.max(...distribution))]
      : EMOTIONS.includes(manualDominant) ? manualDominant : null,
    emotionWeights: distribution ? Object.fromEntries(EMOTIONS.map((key, index) => [key, distribution[index]])) : null,
    contributions: distribution ? Object.fromEntries(CHANNELS.map(({key}, index) => {
      const points = apportion(distribution.map((weight, emotionIndex) =>
        weight * SCENT_PROFILES[EMOTIONS[emotionIndex]][index]), integers[index] * 10);
      return [key, Object.fromEntries(EMOTIONS.map((emotion, emotionIndex) => [emotion, points[emotionIndex] / 10]))];
    })) : null,
  };
}

export function normalizeRecipe(recipe) {
  const values = CHANNELS.map(({key}) => recipe?.percentages?.[key]);
  if (!weights(values)) return null;
  const integers = apportion(values, 100);
  const distribution = emotionDistribution(recipe?.emotionWeights);
  // Only retain provenance if those emotion weights actually reproduce this recipe.
  // Caller-supplied contributions are never trusted or copied.
  const reproducible = distribution && apportion(rawIngredients(distribution), 100)
    .every((value, index) => value === integers[index]);
  return makeRecipe(integers, reproducible ? distribution : null, recipe?.dominant);
}

export function recipeForScores(scores) {
  const distribution = emotionDistribution(scores);
  if (!distribution) return null;
  return makeRecipe(apportion(rawIngredients(distribution), 100), distribution);
}

export function explainIngredient(recipe, key) {
  const channel = CHANNELS.find(item => item.key === key);
  const normalized = normalizeRecipe(recipe);
  if (!channel || !normalized) return {percent: 0, contributions: [], rationale: '暂无可解释的原料配方。'};
  const percent = normalized.percentages[key];
  if (!normalized.emotionWeights) return {
    percent, contributions: [], rationale: `${channel.label}占 ${percent}%。此配方没有情绪来源记录，仅显示原料构成。`,
  };
  const contributions = EMOTIONS.map(emotion => ({emotion,
    weight: normalized.emotionWeights[emotion], points: normalized.contributions[key][emotion]}))
    .filter(item => item.points > 0).sort((a, b) => b.points - a.points);
  const source = contributions.slice(0, 2).map(item => `${EMOTION_LABELS[item.emotion]}贡献 ${item.points.toFixed(1)} 个百分点`).join('、');
  return {percent, contributions, rationale: percent
    ? `在本作品的艺术映射中，${source}。${channel.story}`
    : `当前配方未分配${channel.label}；这些关联由创作者设定。`};
}
