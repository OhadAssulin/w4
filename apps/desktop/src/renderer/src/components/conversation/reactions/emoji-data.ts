// A compact emoji set for the reaction picker, with search keywords.
// "<emoji> keyword keyword|…" per category keeps it small and readable.

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

const RAW: Record<string, string> = {
  Smileys:
    "😀 grin happy|😃 smile happy|😄 smile laugh|😁 grin beam|😆 laugh|😅 sweat laugh|🤣 rofl laugh|😂 joy laugh tears|🙂 smile|😉 wink|😊 blush smile|😇 angel|🥰 love hearts|😍 heart eyes love|🤩 star struck|😘 kiss|😋 yum tasty|😛 tongue|😜 wink tongue|🤪 zany crazy|🤗 hug|🤭 oops|🤫 shush|🤔 thinking|🤨 eyebrow skeptical|😐 neutral|😑 expressionless|😶 speechless|🙄 eye roll|😏 smirk|😬 grimace|😌 relieved|😔 pensive|😪 sleepy|😴 sleep|😷 mask sick|🤒 ill|🤯 mind blown|🥳 party celebrate|😎 cool sunglasses|🤓 nerd|🧐 monocle|😕 confused|😟 worried|🙁 frown|😮 wow surprised|😯 hushed|😲 astonished|😳 flushed|🥺 pleading|😢 cry sad|😭 sob|😱 scream|😖 confounded|😣 persevere|😞 disappointed|😓 sweat|😩 weary|😫 tired|🥱 yawn|😤 triumph|😡 angry|😠 mad|🤬 swear|💀 skull dead|💩 poop|🤡 clown|👻 ghost|👽 alien|🤖 robot",
  People:
    "👍 thumbs up yes like|👎 thumbs down no|👌 ok|✌️ peace victory|🤞 fingers crossed luck|🤟 love you|🤘 rock|🤙 call me|👈 left|👉 right|👆 up|👇 down|👋 wave hello bye|🤚 raised back|✋ hand stop|🖐️ hand|👏 clap applause|🙌 raise hands hooray|👐 open hands|🤲 palms|🤝 handshake deal|🙏 pray thanks please|💪 strong muscle|👀 eyes look|🧠 brain|🫶 heart hands|🫡 salute|🤷 shrug|🤦 facepalm|🙋 raise hand|🙇 bow|💃 dance|🕺 dance|🏃 run",
  Hearts:
    "❤️ heart love red|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|💜 purple heart|🖤 black heart|🤍 white heart|🤎 brown heart|💔 broken heart|❣️ heart exclamation|💕 two hearts|💞 revolving hearts|💓 beating heart|💗 growing heart|💖 sparkling heart|💘 cupid|💝 gift heart|💯 hundred perfect|✨ sparkles|🔥 fire lit|⭐ star|🌟 glowing star|💥 boom",
  Animals:
    "🐶 dog|🐱 cat|🐭 mouse|🐰 rabbit|🦊 fox|🐻 bear|🐼 panda|🐨 koala|🐯 tiger|🦁 lion|🐮 cow|🐷 pig|🐸 frog|🐵 monkey|🙈 see no evil|🙉 hear no evil|🙊 speak no evil|🐔 chicken|🐧 penguin|🐦 bird|🦄 unicorn|🐝 bee|🦋 butterfly|🐢 turtle|🐙 octopus|🐬 dolphin|🐳 whale|🌸 blossom flower|🌹 rose|🌻 sunflower|🌵 cactus|🌲 tree|🍀 clover luck",
  Food:
    "🍎 apple|🍌 banana|🍓 strawberry|🍉 watermelon|🍕 pizza|🍔 burger|🍟 fries|🌮 taco|🍣 sushi|🍜 noodles ramen|🍝 pasta|🥗 salad|🍰 cake|🎂 birthday cake|🍩 donut|🍪 cookie|🍫 chocolate|🍿 popcorn|☕ coffee|🍵 tea|🍺 beer|🍷 wine|🥂 cheers toast|🍾 champagne|🧋 boba",
  Activities:
    "🎉 party tada celebrate|🎊 confetti|🎈 balloon|🎁 gift present|🏆 trophy win|🥇 gold first|⚽ soccer football|🏀 basketball|🎾 tennis|🏈 football|🎮 game|🎲 dice|🎯 target bullseye|🎵 music note|🎶 music|🎸 guitar|🎤 mic sing|🎬 movie|📸 camera photo|🎨 art",
  Travel:
    "✈️ plane flight travel|🚗 car|🚕 taxi|🚌 bus|🚆 train|🚲 bike|🚀 rocket launch|🏠 home house|🏖️ beach|🏔️ mountain|🌍 earth world|🗺️ map|🌙 moon night|☀️ sun|🌧️ rain|⛄ snowman|🌈 rainbow|⏰ alarm clock|⌛ hourglass time",
  Objects:
    "📱 phone|💻 laptop|⌚ watch|📷 camera|💡 idea bulb|📚 books|✏️ pencil|📝 memo note|📌 pin|📎 paperclip|🔑 key|🔒 lock|💰 money|💳 card|🛒 cart shopping|📦 package|📅 calendar|📈 chart up|📉 chart down|🔔 bell|📣 megaphone|🧭 compass",
  Symbols:
    "✅ check done yes|☑️ checkbox|✔️ check|❌ cross no|❓ question|❗ exclamation|⚠️ warning|🚫 no forbidden|⛔ stop|🆗 ok|🆕 new|🔝 top|➕ plus|➖ minus|💤 zzz sleep|🔁 repeat|▶️ play|⏸️ pause|🎯 goal|💬 speech chat|💭 thought",
};

export interface EmojiEntry {
  char: string;
  keywords: string;
}

export const EMOJI_CATEGORIES: { name: string; emojis: EmojiEntry[] }[] = Object.entries(RAW).map(([name, raw]) => ({
  name,
  emojis: raw.split("|").map((e) => {
    const [char = "", ...words] = e.trim().split(" ");
    return { char, keywords: words.join(" ") };
  }),
}));

export function searchEmoji(query: string): EmojiEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const seen = new Set<string>();
  return EMOJI_CATEGORIES.flatMap((c) => c.emojis).filter((e) => {
    if (seen.has(e.char) || !e.keywords.split(" ").some((w) => w.startsWith(q))) return false;
    seen.add(e.char);
    return true;
  });
}
