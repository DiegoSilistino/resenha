/**
 * "Jogando X", como no Discord. O app do Windows lista os programas abertos a cada 15 s (poucas dezenas
 * de ms, sem abrir processo nenhum) e aqui se decide o que é jogo. O servidor só guarda o nome enquanto
 * a conexão está aberta, e quem está invisível não aparece jogando para ninguém.
 */
import { desktop, type GameScan } from "./desktop.ts";
import { realtime } from "./realtime.ts";
import { useSettings } from "../state/settings.ts";

const SCAN_MS = 15_000;

/** Programas da Steam que não são jogo (ficariam aparecendo o tempo todo). */
const STEAM_NOT_GAMES = new Set([
  431960, // Wallpaper Engine
  250820, // SteamVR
  993090, // Lossless Scaling
  629520, // Soundpad
  365670, // Blender
]);

/**
 * .exe (em minúsculas) -> nome do jogo.
 * shortcut: lista fixa dos mais jogados; outro jogo só aparece se for aberto pela Steam. Para incluir, é
 * só pôr o .exe aqui (o app não precisa ser reinstalado).
 */
export const KNOWN_GAMES = new Map<string, string>(
  Object.entries({
    "fortniteclient-win64-shipping.exe": "Fortnite",
    "valorant-win64-shipping.exe": "VALORANT",
    "league of legends.exe": "League of Legends",
    "robloxplayerbeta.exe": "Roblox",
    "minecraft.windows.exe": "Minecraft",
    "gta5.exe": "Grand Theft Auto V",
    "gta5_enhanced.exe": "Grand Theft Auto V",
    "fivem.exe": "FiveM",
    "cs2.exe": "Counter-Strike 2",
    "dota2.exe": "Dota 2",
    "rocketleague.exe": "Rocket League",
    "r5apex.exe": "Apex Legends",
    "r5apex_dx12.exe": "Apex Legends",
    "overwatch.exe": "Overwatch 2",
    "cod.exe": "Call of Duty",
    "fc25.exe": "EA SPORTS FC 25",
    "fc26.exe": "EA SPORTS FC 26",
    "efootball.exe": "eFootball",
    "tslgame.exe": "PUBG: BATTLEGROUNDS",
    "rainbowsix.exe": "Rainbow Six Siege",
    "rainbowsix_vulkan.exe": "Rainbow Six Siege",
    "rustclient.exe": "Rust",
    "deadbydaylight-win64-shipping.exe": "Dead by Daylight",
    "deadbydaylight-egs-shipping.exe": "Dead by Daylight",
    "fallguys_client_game.exe": "Fall Guys",
    "among us.exe": "Among Us",
    "brawlhalla.exe": "Brawlhalla",
    "stumble guys.exe": "Stumble Guys",
    "lethal company.exe": "Lethal Company",
    "repo.exe": "R.E.P.O.",
    "phasmophobia.exe": "Phasmophobia",
    "marvel-win64-shipping.exe": "Marvel Rivals",
    "discovery.exe": "THE FINALS",
    "deadlock.exe": "Deadlock",
    "helldivers2.exe": "HELLDIVERS 2",
    "escapefromtarkov.exe": "Escape from Tarkov",
    "genshinimpact.exe": "Genshin Impact",
    "starrail.exe": "Honkai: Star Rail",
    "zenlesszonezero.exe": "Zenless Zone Zero",
    "palworld-win64-shipping.exe": "Palworld",
    "terraria.exe": "Terraria",
    "stardew valley.exe": "Stardew Valley",
    "valheim.exe": "Valheim",
    "sotgame.exe": "Sea of Thieves",
    "destiny2.exe": "Destiny 2",
    "warframe.x64.exe": "Warframe",
    "wow.exe": "World of Warcraft",
    "hearthstone.exe": "Hearthstone",
    "diablo iv.exe": "Diablo IV",
    "lostark.exe": "Lost Ark",
    "albion-online.exe": "Albion Online",
    "pointblank.exe": "Point Blank",
    "crossfire.exe": "CrossFire",
    "aces.exe": "War Thunder",
    "worldoftanks.exe": "World of Tanks",
    "eldenring.exe": "ELDEN RING",
    "cyberpunk2077.exe": "Cyberpunk 2077",
    "rdr2.exe": "Red Dead Redemption 2",
    "witcher3.exe": "The Witcher 3",
    "bg3.exe": "Baldur's Gate 3",
    "bg3_dx11.exe": "Baldur's Gate 3",
    "hogwartslegacy.exe": "Hogwarts Legacy",
    "b1-win64-shipping.exe": "Black Myth: Wukong",
    "monsterhunterwilds.exe": "Monster Hunter Wilds",
    "ts4_x64.exe": "The Sims 4",
    "forzahorizon5.exe": "Forza Horizon 5",
    "haloinfinite.exe": "Halo Infinite",
    "streetfighter6.exe": "Street Fighter 6",
    "polaris-win64-shipping.exe": "TEKKEN 8",
    "mk12.exe": "Mortal Kombat 1",
    "eurotrucks2.exe": "Euro Truck Simulator 2",
    "projectzomboid64.exe": "Project Zomboid",
    "7daystodie.exe": "7 Days to Die",
    "dayz_x64.exe": "DayZ",
    "factorio.exe": "Factorio",
    "rimworldwin64.exe": "RimWorld",
    "subnautica.exe": "Subnautica",
    "hollow_knight.exe": "Hollow Knight",
    "geometrydash.exe": "Geometry Dash",
    "osu!.exe": "osu!",
    "bloonstd6.exe": "Bloons TD 6",
    "left4dead2.exe": "Left 4 Dead 2",
    "tf_win64.exe": "Team Fortress 2",
    "gmod.exe": "Garry's Mod",
  }),
);

/** O jogo aberto: o que a Steam diz estar rodando, senão o primeiro da lista que estiver aberto. */
export function detectGame(scan: GameScan | null): string | null {
  if (!scan) return null;
  if (scan.steam && !STEAM_NOT_GAMES.has(scan.steam.id)) return scan.steam.name;
  for (const exe of scan.processes) {
    const game = KNOWN_GAMES.get(exe);
    if (game) return game;
  }
  return null;
}

/** Último jogo avisado ao servidor. */
let sent: string | null = null;

async function check() {
  const game = useSettings.getState().showGame ? detectGame(await desktop!.scanGames!().catch(() => null)) : null;
  if (game === sent) return;
  sent = game;
  realtime.send({ type: "game", game });
}

if (desktop?.scanGames) {
  void check();
  setInterval(() => void check(), SCAN_MS);
  useSettings.subscribe((s, prev) => {
    if (s.showGame !== prev.showGame) void check();
  });
  // conexão nova (ou que caiu e voltou) começa sem jogo no servidor
  realtime.onHello(() => {
    if (sent) realtime.send({ type: "game", game: sent });
  });
}
