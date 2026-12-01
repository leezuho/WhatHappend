import { brief } from "@/lib/ai/brief";
import { insights } from "@/lib/ai/insights";
import { macronote } from "@/lib/ai/macronote";
import { technote } from "@/lib/ai/technote";
import { themes } from "@/lib/ai/themes";
import { translate } from "@/lib/ai/translate";
import { airquality } from "./airquality";
import { binance } from "./binance";
import { etfflows } from "./etfflows";
import { bis } from "./bis";
import { calendar } from "./calendar";
import { surprise } from "./surprise";
import { releases } from "./releases";
import { cloudstatus } from "./cloudstatus";
import { changes } from "./changes";
import { telegram } from "./telegram";
import { cnbc } from "./cnbc";
import { cot } from "./cot";
import { co2 } from "./co2";
import { coingecko } from "./coingecko";
import { defillama } from "./defillama";
import { deribit } from "./deribit";
import { eonet } from "./eonet";
import { fng } from "./fng";
import { fred } from "./fred";
import { gdacs } from "./gdacs";
import { gdelt } from "./gdelt";
import { gistemp } from "./gistemp";
import { gpr } from "./gpr";
import { gprc } from "./gprc";
import { portwatch } from "./portwatch";
import { uspolicy } from "./uspolicy";
import { gscpi } from "./gscpi";
import { hackernews } from "./hackernews";
import { huggingface } from "./huggingface";
import { ibge } from "./ibge";
import { mospi } from "./mospi";
import { nso } from "./nso";
import { imf } from "./imf";
import { imfcpi } from "./imfcpi";
import { kalshi } from "./kalshi";
import { kev } from "./kev";
import { twse } from "./twse";
import { hnhiring } from "./hnhiring";
import { eol } from "./eol";
import { arena } from "./arena";
import { sec13f } from "./sec13f";
import { lobsters } from "./lobsters";
import { gtrends } from "./gtrends";
import { vnexpress } from "./vnexpress";
import { spaceweather } from "./spaceweather";
import { pkgtrends } from "./pkgtrends";
import { epoch } from "./epoch";
import { launches } from "./launches";
import { mempool } from "./mempool";
import { oecd } from "./oecd";
import { openrouter } from "./openrouter";
import { polymarket } from "./polymarket";
import { rss } from "./rss";
import { sbv } from "./sbv";
import { sjc } from "./sjc";
import type { Source } from "./types";
import { usgs } from "./usgs";
import { vcb } from "./vcb";
import { vnindex } from "./vnindex";
import { vnstocks } from "./vnstocks";
import { vnflows } from "./vnflows";
import { vnvalue } from "./vnvalue";
import { sbvrate } from "./sbvrate";
import { petrolimex } from "./petrolimex";
import { ibrate } from "./ibrate";
import { ibfriday } from "./ibfriday";
import { who } from "./who";
import { wikipedia } from "./wikipedia";
import { worldbank } from "./worldbank";
import { yahoo } from "./yahoo";

// Registry: adding a source = one file + one line here (+ its entry in config/sources.ts).
export const sources: Source[] = [
  // markets & macro
  yahoo,
  fred,
  imf,
  bis,
  oecd,
  imfcpi,
  worldbank,
  cnbc,
  ibge,
  mospi,
  nso,
  gpr,
  gscpi,
  cot,
  // geopolitics
  portwatch,
  gprc,
  uspolicy,
  // news & AI
  rss,
  translate,
  brief,
  insights,
  macronote,
  technote,
  themes,
  changes,
  telegram,
  // map
  usgs,
  gdacs,
  eonet,
  gdelt,
  // trending, calendar, prediction
  wikipedia,
  hackernews,
  calendar,
  surprise,
  releases,
  launches,
  polymarket,
  kalshi,
  // planet & health
  co2,
  gistemp,
  airquality,
  who,
  // Vietnam
  vnindex,
  vnstocks,
  vnflows,
  vnvalue,
  sbvrate,
  petrolimex,
  ibrate,
  ibfriday,
  sjc,
  vcb,
  sbv,
  gtrends,
  vnexpress,
  // crypto
  coingecko,
  fng,
  deribit,
  defillama,
  mempool,
  binance,
  etfflows,
  // technology
  cloudstatus,
  openrouter,
  huggingface,
  kev,
  twse,
  hnhiring,
  eol,
  arena,
  lobsters,
  spaceweather,
  pkgtrends,
  epoch,
  sec13f,
];
