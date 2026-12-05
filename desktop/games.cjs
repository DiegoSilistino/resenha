// Jogo aberto ("Jogando X", como no Discord): a lista de programas abertos e o jogo que a Steam diz estar
// rodando, direto na API do Windows (koffi). Uma consulta leva poucas dezenas de ms e não abre processo
// nenhum; o tasklist levava segundos. Quem decide o que é jogo é o site, para a lista crescer sem reinstalar.
let api = null;
try {
  const koffi = require("koffi");
  const kernel32 = koffi.load("kernel32.dll");
  const advapi32 = koffi.load("advapi32.dll");
  const ENTRY = koffi.struct("PROCESSENTRY32W", {
    dwSize: "uint32",
    cntUsage: "uint32",
    th32ProcessID: "uint32",
    th32DefaultHeapID: "uintptr",
    th32ModuleID: "uint32",
    cntThreads: "uint32",
    th32ParentProcessID: "uint32",
    pcPriClassBase: "int32",
    dwFlags: "uint32",
    szExeFile: koffi.array("char16", 260, "String"),
  });
  api = {
    entrySize: koffi.sizeof(ENTRY),
    snapshot: kernel32.func("void* __stdcall CreateToolhelp32Snapshot(uint32 flags, uint32 pid)"),
    first: kernel32.func("bool __stdcall Process32FirstW(void* snap, _Inout_ PROCESSENTRY32W* entry)"),
    next: kernel32.func("bool __stdcall Process32NextW(void* snap, _Inout_ PROCESSENTRY32W* entry)"),
    close: kernel32.func("bool __stdcall CloseHandle(void* handle)"),
    regGet: advapi32.func(
      "long __stdcall RegGetValueW(intptr key, str16 subKey, str16 value, uint32 flags, void* type, _Out_ uint8_t* data, _Inout_ uint32* size)",
    ),
  };
} catch {
  // sem o módulo (ou fora do Windows): o site só não mostra o jogo
}

const HKEY_CURRENT_USER = -2147483647; // (LONG)0x80000001, estendido com sinal como o Windows espera
const RRF_RT_REG_SZ = 0x02;
const RRF_RT_REG_DWORD = 0x10;

/** Valor do registro do usuário (texto ou número); null se não existir. */
function readRegistry(subKey, value, flags) {
  const data = Buffer.alloc(1024);
  const size = [data.length];
  if (api.regGet(HKEY_CURRENT_USER, subKey, value, flags, null, data, size) !== 0) return null;
  return flags === RRF_RT_REG_DWORD ? data.readUInt32LE(0) : data.toString("utf16le", 0, Math.max(0, size[0] - 2));
}

/** Nomes dos .exe abertos agora, em minúsculas e sem repetir. */
function processNames() {
  const snap = api.snapshot(2, 0); // TH32CS_SNAPPROCESS
  const names = new Set();
  try {
    const entry = { dwSize: api.entrySize };
    for (let ok = api.first(snap, entry); ok; ok = api.next(snap, entry)) names.add(entry.szExeFile.toLowerCase());
  } finally {
    api.close(snap);
  }
  return [...names];
}

/** { processes, steam: { id, name } | null }, ou null sem acesso à API do Windows. */
function scanGames() {
  if (!api) return null;
  const processes = processNames();
  let steam = null;
  if (processes.includes("steam.exe")) {
    const id = readRegistry("Software\\Valve\\Steam", "RunningAppID", RRF_RT_REG_DWORD);
    const name = id ? readRegistry(`Software\\Valve\\Steam\\Apps\\${id}`, "Name", RRF_RT_REG_SZ) : null;
    if (name) steam = { id, name };
  }
  return { processes, steam };
}

module.exports = { scanGames, readRegistry, RRF_RT_REG_SZ, RRF_RT_REG_DWORD };
