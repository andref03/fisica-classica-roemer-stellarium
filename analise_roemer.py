#!/usr/bin/env python3
"""Leitura e regressão dos registros Stellarium da atividade de Rømer."""
import argparse
from pathlib import Path
import pandas as pd
import numpy as np
import matplotlib.pyplot as plt

C_REF = 299792.458
AU_KM = 149597870.7


def parse_datetime(value):
    """Parse ISO-like timestamps, including explicit UTC offsets."""
    return pd.to_datetime(value, utc=True, errors="raise")


def linear_fit(distance_km, delta_s):
    x = np.asarray(distance_km, dtype=float)
    y = np.asarray(delta_s, dtype=float)
    if len(x) < 3:
        raise ValueError("São necessárias ao menos 3 ocorrências efetivas.")
    xm, ym = x.mean(), y.mean()
    b = np.sum((x-xm)*(y-ym))/np.sum((x-xm)**2)
    a = ym-b*xm
    residual = y-(a+b*x)
    dof = len(x)-2
    if dof <= 0:
        raise ValueError("Grau de liberdade insuficiente para estimar incerteza.")
    sigma_y = np.sqrt(np.sum(residual**2)/dof)
    sigma_b = sigma_y/np.sqrt(np.sum((x-xm)**2))
    sigma_a = sigma_y*np.sqrt(1/len(x)+xm**2/np.sum((x-xm)**2))
    c = 1/b
    sigma_c = sigma_b/(b*b)
    return a, b, c, sigma_a, sigma_b, sigma_c, residual


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("csv", nargs="?", default="dados_roemer_template.csv")
    parser.add_argument("--saida", default="resultados_roemer")
    args = parser.parse_args()

    df = pd.read_csv(args.csv)
    required = {"id","epoca","tipo_evento","t_sem","t_com","D_UA","versao","criterio","evidencia","descartado"}
    missing = required.difference(df.columns)
    if missing:
        raise ValueError(f"Colunas ausentes: {sorted(missing)}")

    desc = df["descartado"].fillna("").astype(str).str.strip().str.lower()
    df = df[~desc.isin(["sim","s","yes","true","1"])].copy()
    if df.empty:
        raise ValueError("Não há eventos efetivos: preencha o CSV ou revise a marcação descartado.")

    df["t_sem"] = df["t_sem"].map(parse_datetime)
    df["t_com"] = df["t_com"].map(parse_datetime)
    df["delta_s"] = (df["t_com"]-df["t_sem"]).dt.total_seconds()
    df["D_km"] = df["D_UA"].astype(float)*AU_KM

    out = Path(args.saida)
    out.mkdir(parents=True, exist_ok=True)
    df.to_csv(out/"dados_calculados.csv", index=False)

    # Seleciona épocas distribuídas por todo o intervalo, sem usar o valor
    # de c de referência para escolher eventos.
    epocas = sorted(df["epoca"].dropna().unique())
    complete = df

    def distributed_epochs(count):
        if len(epocas) <= count:
            return epocas
        indexes = np.linspace(0, len(epocas)-1, count, dtype=int)
        return [epocas[i] for i in indexes]

    def first_per_epoch(count):
        selected = complete[complete["epoca"].isin(distributed_epochs(count))]
        return selected.groupby("epoca", sort=True).head(1).reset_index(drop=True)

    def first_two_per_epoch(count):
        selected = complete[complete["epoca"].isin(distributed_epochs(count))]
        return selected.groupby("epoca", sort=True).head(2).reset_index(drop=True)

    samples = {
        "3_eventos": first_per_epoch(3),
        "12_eventos": first_per_epoch(12),
        "24_eventos": first_two_per_epoch(12),
        "completa": complete,
    }
    rows = []
    for name, sample in samples.items():
        if len(sample) < 3:
            print(f"{name}: dados insuficientes ({len(sample)} eventos)")
            continue
        a,b,c,sigma_a,sigma_b,sigma_c,residual = linear_fit(sample["D_km"], sample["delta_s"])
        rows.append([name,len(sample),a,sigma_a,b,sigma_b,c,sigma_c,100*abs(c-C_REF)/C_REF])

        fig, axes = plt.subplots(1,2,figsize=(10,4), constrained_layout=True)
        axes[0].scatter(sample["D_km"], sample["delta_s"], s=35, label="Eventos")
        x = np.linspace(sample["D_km"].min(), sample["D_km"].max(), 200)
        axes[0].plot(x,a+b*x,label=f"δ = ({a:.4g} s) + ({b:.4g} s/km)D")
        axes[0].set_xlabel("D (km)"); axes[0].set_ylabel("δ (s)")
        axes[0].legend(); axes[0].grid(True,alpha=.25)
        axes[1].axhline(0,color="gray",lw=1)
        axes[1].scatter(sample["D_km"],residual,s=35)
        axes[1].set_xlabel("D (km)"); axes[1].set_ylabel("Resíduo (s)")
        axes[1].grid(True,alpha=.25)
        fig.suptitle(name)
        fig.savefig(out/f"{name}_ajuste_residuos.png", dpi=200)
        plt.close(fig)

    summary = pd.DataFrame(rows, columns=["amostra","N","a_s","sigma_a_s","b_s_km","sigma_b_s_km","c_km_s","sigma_c_km_s","erro_relativo_percentual"])
    summary.to_csv(out/"resumo_regressoes.csv", index=False)
    print(summary.to_string(index=False))


if __name__ == "__main__":
    main()
