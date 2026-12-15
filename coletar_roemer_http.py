#!/usr/bin/env python3
"""Coleta eventos aparentes de Io/Júpiter pela API HTTP do Stellarium.

O script não usa MCP. Ele requer o Stellarium aberto com Remote Control ativo.
Os dados são gravados em arquivos separados dos resultados anteriores.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any


UTC = timezone.utc
LIGHT_TIME_PROPERTY = "SolarSystem.flagLightTravelTime"
DEFAULT_EPOCHS = (
    "2025-06-26", "2025-07-24", "2025-08-21", "2025-09-18",
    "2025-10-16", "2025-11-13", "2025-12-11", "2026-01-08",
    "2026-02-05", "2026-03-05", "2026-04-02", "2026-04-21",
)
CSV_FIELDS = (
    "id", "epoca", "tipo_evento", "t_sem", "t_com", "delta_s", "D_UA",
    "versao", "criterio", "evidencia", "descartado", "justificativa",
)


def parse_utc(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def iso_utc(value: datetime) -> str:
    return value.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def to_julian_day(value: datetime) -> float:
    return value.timestamp() / 86_400.0 + 2_440_587.5


def angular_separation_deg(first: dict[str, Any], second: dict[str, Any]) -> float:
    """Great-circle separation, using haversine for small angular distances."""
    ra1, dec1 = math.radians(float(first["ra"])), math.radians(float(first["dec"]))
    ra2, dec2 = math.radians(float(second["ra"])), math.radians(float(second["dec"]))
    hav = (
        math.sin((dec2 - dec1) / 2.0) ** 2
        + math.cos(dec1) * math.cos(dec2) * math.sin((ra2 - ra1) / 2.0) ** 2
    )
    return math.degrees(2.0 * math.asin(math.sqrt(min(1.0, max(0.0, hav)))))


def as_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        lowered = value.strip().lower()
        if lowered in {"true", "1", "yes"}:
            return True
        if lowered in {"false", "0", "no"}:
            return False
    raise ValueError(f"Valor booleano inesperado na API do Stellarium: {value!r}")


class StellariumHTTP:
    def __init__(self, base_url: str, timeout: float = 20.0) -> None:
        self.api = base_url.rstrip("/") + "/api"
        self.timeout = timeout

    def _request(self, method: str, path: str, fields: dict[str, Any] | None = None) -> Any:
        url = self.api + path
        data = None
        headers: dict[str, str] = {}
        if fields is not None:
            data = urllib.parse.urlencode({key: str(value) for key, value in fields.items()}).encode()
            headers["Content-Type"] = "application/x-www-form-urlencoded"
        request = urllib.request.Request(url, data=data, headers=headers, method=method)
        last_error: Exception | None = None
        for attempt in range(3):
            try:
                with urllib.request.urlopen(request, timeout=self.timeout) as response:
                    body = response.read().decode("utf-8")
                break
            except urllib.error.HTTPError as exc:
                detail = exc.read().decode("utf-8", errors="replace")
                raise RuntimeError(f"A API respondeu HTTP {exc.code} em {url}: {detail}") from exc
            except (urllib.error.URLError, TimeoutError) as exc:
                last_error = exc
                if attempt < 2:
                    time.sleep(1.0 * (attempt + 1))
        else:
            raise RuntimeError(f"Falha ao acessar {url} após 3 tentativas: {last_error}") from last_error
        if not body.strip():
            return None
        try:
            return json.loads(body)
        except json.JSONDecodeError:
            return body.strip()

    def get(self, path: str, params: dict[str, Any] | None = None) -> Any:
        if params:
            path += "?" + urllib.parse.urlencode(params)
        return self._request("GET", path)

    def post(self, path: str, fields: dict[str, Any]) -> Any:
        return self._request("POST", path, fields)

    def status(self) -> dict[str, Any]:
        result = self.get("/main/status")
        if not isinstance(result, dict) or "time" not in result:
            raise RuntimeError("A API não retornou o estado do Stellarium. Confira o Remote Control.")
        return result

    def properties(self) -> dict[str, Any]:
        result = self.get("/stelproperty/list")
        if not isinstance(result, dict):
            raise RuntimeError("A API não retornou a lista de propriedades do Stellarium.")
        return result

    def set_light_time(self, enabled: bool) -> None:
        properties = self.properties()
        prop = properties.get(LIGHT_TIME_PROPERTY)
        if not isinstance(prop, dict):
            matches = [name for name in properties if "LightTravel" in name or "lightTravel" in name]
            raise RuntimeError(
                f"Propriedade {LIGHT_TIME_PROPERTY!r} não encontrada. "
                f"Propriedades semelhantes: {matches or 'nenhuma'}. "
                "Confira a versão do Stellarium e o identificador da opção de tempo-luz."
            )
        self.post("/stelproperty/set", {"id": LIGHT_TIME_PROPERTY, "value": str(enabled).lower()})
        deadline = time.monotonic() + 5.0
        while time.monotonic() < deadline:
            current = self.properties().get(LIGHT_TIME_PROPERTY, {}).get("value")
            try:
                if as_bool(current) is enabled:
                    return
            except ValueError:
                pass
            time.sleep(0.05)
        raise RuntimeError(f"O Stellarium não confirmou tempo-luz={'ligado' if enabled else 'desligado'}.")

    def set_time(self, value: datetime, timerate: float = 0.0) -> None:
        self.post("/main/time", {"time": f"{to_julian_day(value):.12f}", "timerate": timerate})
        deadline = time.monotonic() + 10.0
        while time.monotonic() < deadline:
            current = self.status()["time"].get("utc")
            if current:
                difference = abs((parse_utc(current) - value.astimezone(UTC)).total_seconds())
                if difference <= 1.0:
                    return
            time.sleep(0.05)
        raise RuntimeError(f"O Stellarium não confirmou o horário solicitado: {iso_utc(value)}.")

    def object_info(self, name: str) -> dict[str, Any]:
        result = self.get("/objects/info", {"name": name, "format": "json"})
        if not isinstance(result, dict):
            raise RuntimeError(f"A API não retornou informações JSON para {name}.")
        return result

    def sample(self, value: datetime) -> dict[str, Any]:
        self.set_time(value)
        io = self.object_info("Io")
        jupiter = self.object_info("Jupiter")
        required = {"ra", "dec", "distance"}
        if not required.issubset(io) or not required.issubset(jupiter):
            raise RuntimeError("A API não retornou RA/Dec/distância para Io e Júpiter.")
        return {
            "utc": iso_utc(value),
            "sep_deg": angular_separation_deg(io, jupiter),
            "D_UA": float(jupiter["distance"]),
            "io_D_UA": float(io["distance"]),
            "jupiter_diam_deg": float(jupiter.get("size-dd", 0.0)),
        }


def find_minima(
    client: StellariumHTTP,
    epoch: str,
    window_days: int,
    coarse_minutes: int,
    refine_minutes: int,
    seed_times: list[datetime] | None = None,
) -> list[dict[str, Any]]:
    center = datetime.strptime(epoch, "%Y-%m-%d").replace(tzinfo=UTC)
    start, end = center - timedelta(days=window_days), center + timedelta(days=window_days)
    cache: dict[datetime, dict[str, Any]] = {}

    def sample_at(value: datetime) -> dict[str, Any]:
        value = value.replace(second=0, microsecond=0)
        if value not in cache:
            cache[value] = client.sample(value)
        return cache[value]

    step = timedelta(minutes=coarse_minutes)

    def refine(seed_time: datetime) -> dict[str, Any]:
        """Golden-section search inside the coarse seed's local bracket."""
        left, right = seed_time - step, seed_time + step
        ratio = (math.sqrt(5.0) - 1.0) / 2.0
        first_time = right - ratio * (right - left)
        second_time = left + ratio * (right - left)
        first, second = sample_at(first_time), sample_at(second_time)
        candidates = [first, second, sample_at(seed_time)]
        resolution = timedelta(minutes=refine_minutes)
        while right - left > resolution:
            if first["sep_deg"] <= second["sep_deg"]:
                right, second_time, second = second_time, first_time, first
                first_time = right - ratio * (right - left)
                first = sample_at(first_time)
                candidates.append(first)
            else:
                left, first_time, first = first_time, second_time, second
                second_time = left + ratio * (right - left)
                second = sample_at(second_time)
                candidates.append(second)
        best = dict(min(candidates, key=lambda item: item["sep_deg"]))
        offset_minutes = (parse_utc(best["utc"]) - seed_time).total_seconds() / 60.0
        best["seed_offset_minutes"] = offset_minutes
        best["near_seed_bracket_edge"] = abs(offset_minutes) >= coarse_minutes - max(10, refine_minutes * 2)
        return best

    if seed_times is not None:
        minima = [refine(seed.astimezone(UTC)) for seed in seed_times]
        minima.sort(key=lambda item: parse_utc(item["utc"]))
        return minima

    coarse: list[dict[str, Any]] = []
    value = start
    while value <= end:
        coarse.append(sample_at(value))
        value += step
    if coarse[-1]["utc"] != iso_utc(end):
        coarse.append(sample_at(end))

    minima: list[dict[str, Any]] = []
    for index in range(1, len(coarse) - 1):
        if coarse[index]["sep_deg"] < coarse[index - 1]["sep_deg"] and coarse[index]["sep_deg"] <= coarse[index + 1]["sep_deg"]:
            minima.append(refine(parse_utc(coarse[index]["utc"])))

    minima.sort(key=lambda item: parse_utc(item["utc"]))
    deduplicated: list[dict[str, Any]] = []
    for item in minima:
        if not deduplicated or abs((parse_utc(item["utc"]) - parse_utc(deduplicated[-1]["utc"])).total_seconds()) > coarse_minutes * 60:
            deduplicated.append(item)
        elif item["sep_deg"] < deduplicated[-1]["sep_deg"]:
            deduplicated[-1] = item
    return deduplicated


def read_seed_times(path: Path, epochs: tuple[str, ...]) -> dict[str, dict[str, list[datetime]]]:
    """Read only coarse timestamps from an earlier raw Stellarium scan."""
    payload = json.loads(path.read_text(encoding="utf-8"))
    raw = payload.get("raw", payload)
    seeds: dict[str, dict[str, list[datetime]]] = {"off": {}, "on": {}}
    for epoch in epochs:
        epoch_block = raw.get(epoch, {})
        for mode in ("off", "on"):
            if mode in epoch_block:
                values = epoch_block[mode].get(epoch, [])
            elif mode in raw:
                values = raw[mode].get(epoch, [])
            else:
                values = []
            parsed: list[datetime] = []
            for value in values:
                if "utc" in value:
                    parsed.append(parse_utc(value["utc"]))
                elif "ms" in value:
                    parsed.append(datetime.fromtimestamp(float(value["ms"]) / 1000.0, tz=UTC))
            if not parsed:
                raise ValueError(f"O arquivo de sementes não contém mínimos {mode} para {epoch}.")
            seeds[mode][epoch] = parsed
    return seeds


def classify(sample: dict[str, Any]) -> tuple[str, str]:
    inside_disk = sample["sep_deg"] <= sample["jupiter_diam_deg"] / 2.0
    if not inside_disk:
        return "conjuncao_aparente", "mínimo fora do disco aparente de Júpiter"
    if sample["io_D_UA"] > sample["D_UA"]:
        return "ocultacao", "Io atrás de Júpiter; evento é ocultação, não eclipse na sombra"
    return "transito", "Io à frente de Júpiter; evento é trânsito, não eclipse na sombra"


def pair_events(
    epochs: tuple[str, ...],
    by_mode: dict[str, dict[str, list[dict[str, Any]]]],
    version: str,
    max_pair_minutes: int,
    window_days: int,
    coarse_minutes: int,
    refine_minutes: int,
    seeded: bool = False,
) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    pair_window = timedelta(minutes=max_pair_minutes)
    if seeded:
        search_criterion = (
            f"Mínimo local refinado pela API HTTP em intervalo ±{coarse_minutes} min "
            f"centrado em horários aproximados, resolução final ≤{refine_minutes} min."
        )
    else:
        search_criterion = (
            f"Mínimo local de separação angular Io–Júpiter; janela ±{window_days} dias; "
            f"grade de {coarse_minutes} min e refinamento local de {refine_minutes} min."
        )
    criterion = f"{search_criterion} Pareamento pelo evento mais próximo até ±{max_pair_minutes} min."
    for epoch in epochs:
        off_events = by_mode["off"].get(epoch, [])
        on_events = by_mode["on"].get(epoch, [])
        used_on: set[int] = set()
        for off in off_events:
            off_time = parse_utc(off["utc"])
            available = [
                (abs(parse_utc(on["utc"]) - off_time), index, on)
                for index, on in enumerate(on_events)
                if index not in used_on and abs(parse_utc(on["utc"]) - off_time) <= pair_window
            ]
            paired = min(available, default=None, key=lambda row: row[0])
            if paired is None:
                event_type, _ = classify(off)
                reason = "sem mínimo correspondente no modo com tempo-luz ligado dentro da tolerância"
                records.append(make_record(
                    len(records) + 1, epoch, event_type, off, None, version, criterion,
                    f"OFF: sep={off['sep_deg']:.8f}°; D={off['D_UA']:.8f} UA", reason,
                ))
                continue

            _, on_index, on = paired
            used_on.add(on_index)
            off_type, off_note = classify(off)
            on_type, on_note = classify(on)
            delta = (parse_utc(on["utc"]) - off_time).total_seconds()
            distance = (off["D_UA"] + on["D_UA"]) / 2.0
            reasons: list[str] = []
            if off_type == "conjuncao_aparente" or on_type == "conjuncao_aparente":
                reasons.append("mínimo fora do disco aparente de Júpiter em pelo menos um modo")
            if off_type != on_type:
                reasons.append("classificação geométrica mudou entre modos")
            if delta <= 0:
                reasons.append("modo com tempo-luz não ocorreu depois do modo sem correção")
            if abs(delta) > max_pair_minutes * 60:
                reasons.append("diferença temporal excede a tolerância de pareamento")
            if off.get("near_seed_bracket_edge") or on.get("near_seed_bracket_edge"):
                reasons.append("mínimo a menos de 10 min da borda do intervalo de busca; refinamento inconclusivo")
            evidence = (
                f"OFF: sep={off['sep_deg']:.8f}°, Io={off['io_D_UA']:.8f} UA, "
                f"Júpiter={off['D_UA']:.8f} UA; ON: sep={on['sep_deg']:.8f}°, "
                f"Io={on['io_D_UA']:.8f} UA, Júpiter={on['D_UA']:.8f} UA; "
                f"D médio={distance:.8f} UA; deslocamento dos centros OFF/ON="
                f"{off.get('seed_offset_minutes', float('nan')):.1f}/{on.get('seed_offset_minutes', float('nan')):.1f} min; "
                f"{off_note}; {on_note}."
            )
            records.append({
                "id": f"H{len(records) + 1:03d}", "epoca": epoch,
                "tipo_evento": off_type if off_type == on_type else f"{off_type}/{on_type}",
                "t_sem": off["utc"], "t_com": on["utc"], "delta_s": delta,
                "D_UA": distance, "versao": version, "criterio": criterion,
                "evidencia": evidence, "descartado": "sim" if reasons else "nao",
                "justificativa": "; ".join(reasons),
            })

        for index, on in enumerate(on_events):
            if index in used_on:
                continue
            event_type, _ = classify(on)
            records.append(make_record(
                len(records) + 1, epoch, event_type, None, on, version, criterion,
                f"ON: sep={on['sep_deg']:.8f}°; D={on['D_UA']:.8f} UA",
                "sem mínimo correspondente no modo sem tempo-luz dentro da tolerância",
            ))
    return records


def make_record(
    number: int,
    epoch: str,
    event_type: str,
    off: dict[str, Any] | None,
    on: dict[str, Any] | None,
    version: str,
    criterion: str,
    evidence: str,
    reason: str,
) -> dict[str, Any]:
    return {
        "id": f"H{number:03d}", "epoca": epoch, "tipo_evento": event_type,
        "t_sem": off["utc"] if off else "", "t_com": on["utc"] if on else "",
        "delta_s": "", "D_UA": off["D_UA"] if off else (on["D_UA"] if on else ""),
        "versao": version, "criterio": criterion, "evidencia": evidence,
        "descartado": "sim", "justificativa": reason,
    }


def write_outputs(
    csv_path: Path,
    json_path: Path,
    metadata: dict[str, Any],
    records: list[dict[str, Any]],
) -> None:
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    json_path.parent.mkdir(parents=True, exist_ok=True)
    csv_tmp, json_tmp = csv_path.with_suffix(csv_path.suffix + ".tmp"), json_path.with_suffix(json_path.suffix + ".tmp")
    try:
        with csv_tmp.open("w", newline="", encoding="utf-8-sig") as stream:
            writer = csv.DictWriter(stream, fieldnames=CSV_FIELDS, extrasaction="ignore")
            writer.writeheader()
            writer.writerows(records)
        json_tmp.write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")
        csv_tmp.replace(csv_path)
        json_tmp.replace(json_path)
    finally:
        csv_tmp.unlink(missing_ok=True)
        json_tmp.unlink(missing_ok=True)


def write_checkpoint(path: Path, config: dict[str, Any], by_mode: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(
        json.dumps({"config": config, "events_by_mode": by_mode}, ensure_ascii=False),
        encoding="utf-8",
    )
    temporary.replace(path)


def read_checkpoint(path: Path, config: dict[str, Any]) -> dict[str, Any]:
    if not path.exists():
        return {"off": {}, "on": {}}
    payload = json.loads(path.read_text(encoding="utf-8"))
    if payload.get("config") != config:
        raise RuntimeError(
            f"Checkpoint {path} tem outros parâmetros. Use --restart para descartá-lo "
            "ou escolha outro caminho com --checkpoint."
        )
    data = payload.get("events_by_mode", {})
    return {"off": data.get("off", {}), "on": data.get("on", {})}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:8090", help="URL do Remote Control do Stellarium")
    parser.add_argument("--epochs", default=",".join(DEFAULT_EPOCHS), help="Datas UTC separadas por vírgula (AAAA-MM-DD)")
    parser.add_argument("--window-days", type=int, default=3, help="Meia largura da janela de busca")
    parser.add_argument("--coarse-minutes", type=int, default=60, help="Passo da busca inicial")
    parser.add_argument("--refine-minutes", type=int, default=2, help="Passo do refinamento local")
    parser.add_argument("--max-pair-minutes", type=int, default=120, help="Tolerância para parear mínimos entre modos")
    parser.add_argument("--stellarium-version", default="não informada", help="Versão exibida em Ajuda > Sobre")
    parser.add_argument("--seed-json", type=Path, help="JSON bruto anterior; seus horários servem apenas como centros para novo refinamento HTTP")
    parser.add_argument("--csv", type=Path, default=Path("dados_roemer_http.csv"), help="CSV de saída (separado dos dados atuais)")
    parser.add_argument("--json", type=Path, default=Path("dados_roemer_http.json"), help="JSON bruto de saída")
    parser.add_argument("--checkpoint", type=Path, default=Path(".local/roemer_http_checkpoint.json"), help="Checkpoint para continuar após timeout/interrupção")
    parser.add_argument("--restart", action="store_true", help="Descarta o checkpoint antes de começar")
    parser.add_argument("--force", action="store_true", help="Permite substituir explicitamente os arquivos de saída")
    args = parser.parse_args()

    if args.window_days < 1 or args.coarse_minutes < 2 or args.refine_minutes < 1 or args.max_pair_minutes < 1:
        parser.error("janela e passos devem ser positivos; a grade inicial deve ter ao menos 2 minutos")
    if args.coarse_minutes % args.refine_minutes:
        parser.error("--coarse-minutes deve ser múltiplo de --refine-minutes")
    if args.csv.resolve() == args.json.resolve():
        parser.error("CSV e JSON precisam de caminhos diferentes")
    if not args.force and (args.csv.exists() or args.json.exists()):
        parser.error("um arquivo de saída já existe; escolha outros nomes ou use --force para substituí-lo")
    epochs = tuple(item.strip() for item in args.epochs.split(",") if item.strip())
    if not epochs:
        parser.error("informe ao menos uma época")
    for epoch in epochs:
        try:
            datetime.strptime(epoch, "%Y-%m-%d")
        except ValueError:
            parser.error(f"época inválida: {epoch!r}; use AAAA-MM-DD")
    seeds = read_seed_times(args.seed_json, epochs) if args.seed_json else None

    checkpoint_config = {
        "base_url": args.base_url, "epochs": list(epochs), "window_days": args.window_days,
        "coarse_minutes": args.coarse_minutes, "refine_minutes": args.refine_minutes,
        "max_pair_minutes": args.max_pair_minutes, "stellarium_version": args.stellarium_version,
        "seed_json": str(args.seed_json.resolve()) if args.seed_json else None,
    }
    if args.restart:
        args.checkpoint.unlink(missing_ok=True)
    by_mode = read_checkpoint(args.checkpoint, checkpoint_config)

    client = StellariumHTTP(args.base_url)
    initial_status = client.status()
    initial_time = parse_utc(initial_status["time"]["utc"])
    initial_rate = float(initial_status["time"].get("timerate", 0.0))
    initial_props = client.properties()
    initial_light_time_value = initial_props.get(LIGHT_TIME_PROPERTY)
    if not isinstance(initial_light_time_value, dict):
        raise RuntimeError(f"Propriedade {LIGHT_TIME_PROPERTY!r} não está disponível nesta instalação.")
    initial_light_time = as_bool(initial_light_time_value.get("value"))

    try:
        for mode, enabled in (("off", False), ("on", True)):
            client.set_light_time(enabled)
            print(f"Correção de tempo-luz {'ligada' if enabled else 'desligada'}.", flush=True)
            for epoch in epochs:
                if epoch in by_mode[mode]:
                    print(f"  {epoch} ({mode}) já está no checkpoint; pulando.", flush=True)
                    continue
                print(f"  procurando mínimos em {epoch} ({mode})...", flush=True)
                by_mode[mode][epoch] = find_minima(
                    client, epoch, args.window_days, args.coarse_minutes, args.refine_minutes,
                    seeds[mode][epoch] if seeds else None,
                )
                write_checkpoint(args.checkpoint, checkpoint_config, by_mode)
                print(f"  {len(by_mode[mode][epoch])} mínimos encontrados.", flush=True)
        records = pair_events(
            epochs, by_mode, args.stellarium_version, args.max_pair_minutes,
            args.window_days, args.coarse_minutes, args.refine_minutes, seeded=bool(seeds),
        )
        metadata = {
            "source": "Stellarium Remote Control HTTP API; coleta sem MCP",
            "base_url": args.base_url,
            "stellarium_version": args.stellarium_version,
            "observer": initial_status.get("location", {}),
            "epochs": list(epochs),
            "window_days": args.window_days,
            "coarse_minutes": args.coarse_minutes,
            "refine_minutes": args.refine_minutes,
            "max_pair_minutes": args.max_pair_minutes,
            "seed_json": str(args.seed_json) if args.seed_json else None,
            "search_method": "refino HTTP em centros aproximados; cada horário foi medido novamente" if seeds else "varredura completa HTTP",
            "light_time_property": LIGHT_TIME_PROPERTY,
            "events_by_mode": by_mode,
            "paired_records": records,
            "note": "Os mínimos angulares classificam trânsito/ocultação aparente; não identificam imersão/emersão na sombra de Júpiter. A simulação não é observação independente de c.",
        }
        write_outputs(args.csv, args.json, metadata, records)
        args.checkpoint.unlink(missing_ok=True)
    finally:
        try:
            client.set_light_time(initial_light_time)
            client.set_time(initial_time, initial_rate)
        except Exception as exc:  # preserve the original collection error, if any
            print(f"Aviso: não foi possível restaurar integralmente o estado inicial do Stellarium: {exc}", flush=True)

    accepted = sum(record["descartado"] == "nao" for record in records)
    print(f"Concluído: {len(records)} pares/registros, {accepted} aceitos.")
    print(f"CSV: {args.csv}\nJSON: {args.json}")


if __name__ == "__main__":
    main()
