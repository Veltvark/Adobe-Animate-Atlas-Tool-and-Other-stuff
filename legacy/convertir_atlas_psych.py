# -*- coding: utf-8 -*-
"""
Convierte atlas de Codename Engine (BTA: Animation.json + LIBRARY/ + MX)
a atlas compatibles con Psych Engine (Animation.json unico con SD + M3D).

Uso: ejecutar en Pydroid3, tocar "Elegir carpeta" y listo.
Crea una carpeta nueva "<carpeta>_psych" con los atlas convertidos.
No toca los originales.
"""
import os
import json
import shutil
import threading

try:
    import tkinter as tk
    from tkinter import filedialog
except Exception:
    tk = None


def leer_json(ruta):
    with open(ruta, "r", encoding="utf-8-sig") as f:
        return json.load(f)


def guardar_json(ruta, data):
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))


def mx_a_m3d(mx):
    # MX  = [a, b, c, d, tx, ty]
    # M3D = matriz 4x4 por columnas
    a, b, c, d, tx, ty = mx
    return [a, b, 0, 0,
            c, d, 0, 0,
            0, 0, 1, 0,
            tx, ty, 0, 1]


def convertir_matrices(obj):
    """Cambia todos los MX por M3D (recursivo). Devuelve cuantos cambio."""
    n = 0
    if isinstance(obj, dict):
        if "MX" in obj and isinstance(obj["MX"], list) and len(obj["MX"]) == 6:
            nuevo = {}
            for k, v in obj.items():       # conserva el orden de las claves
                if k == "MX":
                    nuevo["M3D"] = mx_a_m3d(v)
                    n += 1
                else:
                    nuevo[k] = v
            obj.clear()
            obj.update(nuevo)
        for v in list(obj.values()):
            n += convertir_matrices(v)
    elif isinstance(obj, list):
        for v in obj:
            n += convertir_matrices(v)
    return n


def nombres_simbolos(obj, out):
    if isinstance(obj, dict):
        si = obj.get("SI")
        if isinstance(si, dict) and "SN" in si:
            out.add(si["SN"])
        for v in obj.values():
            nombres_simbolos(v, out)
    elif isinstance(obj, list):
        for v in obj:
            nombres_simbolos(v, out)


def juntar_library(anim, carpeta, log):
    """Mete los simbolos de LIBRARY/*.json dentro de anim['SD']['S']."""
    lib = os.path.join(carpeta, "LIBRARY")
    if not os.path.isdir(lib):
        return 0
    sd = anim.setdefault("SD", {})
    lista = sd.setdefault("S", [])
    ya = set(s.get("SN") for s in lista)

    pendientes = set()
    nombres_simbolos(anim, pendientes)
    vistos = set()
    agregados = 0
    while pendientes:
        sn = pendientes.pop()
        if sn in vistos:
            continue
        vistos.add(sn)
        if sn in ya:
            tl = None
            for s in lista:
                if s.get("SN") == sn:
                    tl = s.get("TL")
            if tl:
                nombres_simbolos(tl, pendientes)
            continue
        ruta = os.path.join(lib, *sn.split("/")) + ".json"
        if not os.path.isfile(ruta):
            log("   ! falta simbolo: " + sn)
            continue
        tl = leer_json(ruta)
        lista.append({"SN": sn, "TL": tl})
        ya.add(sn)
        agregados += 1
        nombres_simbolos(tl, pendientes)
    return agregados


def convertir_atlas(origen, destino, log):
    anim_path = os.path.join(origen, "Animation.json")
    anim = leer_json(anim_path)

    # Metadatos (BTA los deja en metadata.json)
    meta = os.path.join(origen, "metadata.json")
    if "MD" not in anim and os.path.isfile(meta):
        anim["MD"] = leer_json(meta)

    n_sim = juntar_library(anim, origen, log)
    n_mx = convertir_matrices(anim)

    os.makedirs(destino, exist_ok=True)
    guardar_json(os.path.join(destino, "Animation.json"), anim)

    for nombre in os.listdir(origen):
        if nombre.lower().startswith("spritemap") and \
                nombre.lower().endswith((".json", ".png", ".webp")):
            shutil.copy2(os.path.join(origen, nombre),
                         os.path.join(destino, nombre))
    log("   simbolos juntados: %d | matrices MX->M3D: %d" % (n_sim, n_mx))


def procesar(raiz, log):
    raiz = os.path.abspath(raiz.rstrip("/\\"))
    base = os.path.basename(raiz) or "atlas"
    salida = os.path.join(os.path.dirname(raiz), base + "_psych")

    atlas = []
    for dirpath, dirnames, filenames in os.walk(raiz):
        if os.path.basename(dirpath) == "LIBRARY":
            dirnames[:] = []
            continue
        if "Animation.json" in filenames:
            atlas.append(dirpath)
    if not atlas:
        log("No encontre ningun Animation.json en esa carpeta.")
        return

    log("Atlas encontrados: %d\n" % len(atlas))
    ok = 0
    for a in atlas:
        rel = os.path.relpath(a, raiz)
        destino = salida if rel == "." else os.path.join(salida, rel)
        log(">> " + (base if rel == "." else rel))
        try:
            convertir_atlas(a, destino, log)
            ok += 1
        except Exception as e:
            log("   ERROR: %s" % e)
    log("\nListo: %d/%d convertidos." % (ok, len(atlas)))
    log("Salida: " + salida)


def main():
    root = tk.Tk()
    root.title("Atlas -> Psych Engine")
    root.configure(bg="black")
    try:
        root.geometry("480x640")
    except Exception:
        pass

    txt = tk.Text(root, bg="black", fg="#00ff66", insertbackground="white",
                  relief="flat", wrap="word", font=("Courier", 10))
    txt.pack(fill="both", expand=True, padx=8, pady=(8, 4))

    def log(msg):
        def _w():
            txt.insert("end", msg + "\n")
            txt.see("end")
        root.after(0, _w)

    boton = tk.Button(root, text="Elegir carpeta", bg="#222222", fg="white",
                      activebackground="#444444", activeforeground="white",
                      relief="flat", font=("Courier", 14), pady=10)
    boton.pack(fill="x", padx=8, pady=(0, 8))

    def trabajo(ruta):
        try:
            procesar(ruta, log)
        except Exception as e:
            log("ERROR: %s" % e)
        root.after(0, lambda: boton.config(state="normal"))

    def elegir():
        ruta = filedialog.askdirectory(title="Carpeta de los atlas")
        if not ruta:
            return
        txt.delete("1.0", "end")
        log("Carpeta: " + ruta + "\n")
        boton.config(state="disabled")
        threading.Thread(target=trabajo, args=(ruta,), daemon=True).start()

    boton.config(command=elegir)
    log("Toca 'Elegir carpeta'.\nPuede ser un atlas solo o una carpeta\ncon varios atlas dentro (los busca solo).")
    root.mainloop()


if __name__ == "__main__":
    if tk is None:
        print("Tkinter no disponible")
    else:
        main()
