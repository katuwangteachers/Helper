"""Katuwang Keys - the seller's window for making license codes (plan "license" S8, redesigned T9).
Looks like Katuwang but livelier: slate side panel with drawn icons, a gold-lit header band, a dashboard, plan cards, big price.
Every page fits the window: no scrolling (only the client list scrolls when you have many clients).
Runs beside Katuwang.exe, never inside the client folder."""
import os
import tkinter as tk
import tkinter.font as tkfont
from datetime import date
from tkinter import filedialog, messagebox, ttk

import keys_core as core

FONT = "Segoe UI"
LIGHT = dict(bg="#F0EEE8", surface="#FFFFFF", surface2="#FAF9F6", ink="#1E262C", soft="#5A6670", line="#D9DFE6", gold="#D4AF37", gold_hi="#F1D77A",
             gold_text="#7A5F00", good="#2F6B5A", red="#C8553D", side="#1E262C", side_ink="#B9C5C9", side_hover="#2A343B", side_active="#36424A", on_good="#FFFFFF",
             hero1="#1E262C", hero2="#34444E", gold_soft="#FBF3D4")
DARK = dict(LIGHT, bg="#12171B", surface="#1B2329", surface2="#171E23", ink="#EDEAE0", soft="#9DAAB2", line="#2B363D", gold_text="#E3C45A",
            good="#5FA58F", red="#E0735B", side="#0E1316", side_hover="#1A2227", side_active="#26313A", on_good="#0F1A16",
            hero1="#0E1316", hero2="#24323B", gold_soft="#2E2A17")

HERO_H = 86

GUIDE = [
    ("Make your key", "One time only. Step 1: press Make my key, then Back up private key and save it on a flash drive."),
    ("Client pays you", "Step 2: type the client's name, pick the plan. The price, school year and end date fill themselves. Press Make the code."),
    ("Send it", "Step 3 opens by itself. Press Copy message for the client and paste it in Messenger, Viber or GCash chat. Or save the .lic file."),
    ("Client activates", "In Katuwang the client opens License, pastes the code and presses Activate. For a file: Load .lic file."),
    ("Renewing", "My clients > click the client > Renew selected. The new term starts after their current end, so no days are lost."),
    ("Checking a code", "Check a code: paste it to see the name, plan, end date and if it still works."),
]
RULES = ["Never send or share private.key, and never put it in the Katuwang folder you give to clients.",
         "Keep two backups of the private key (flash drive and another place). If it is lost, every client needs a new build.",
         "Each client gets their own code. Do not reuse one code for two clients."]
PLAN_TILE = {"trial": ("Trial", "7 days"), "periods": ("Terms", "pick terms"), "yearly": ("School year", "365 days")}
TITLES = {"home": ("Dashboard", ""), "guide": ("How to use", "Six short steps from payment to a working license."),
          "key": ("Your key", "The secret that makes your codes real. Made once."), "new": ("Make a code", "Do this each time a client pays."),
          "send": ("Send it to your client", "Copy the message and paste it in your chat."), "clients": ("My clients", "Everyone you made a code for."),
          "check": ("Check a code", "See who a code belongs to and if it still works.")}


def mix(a, b, t):
    """Colour between a and b (#rrggbb), t from 0 to 1."""
    pa, pb = [int(a[i:i + 2], 16) for i in (1, 3, 5)], [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return "#%02x%02x%02x" % tuple(round(x + (y - x) * t) for x, y in zip(pa, pb))


def draw_icon(cv, name, col):
    """Small line icons drawn on an 18x18 canvas, so they look the same on every PC (no font needed)."""
    cv.delete("all")
    o = dict(outline=col, width=2)
    ln = dict(fill=col, width=2, capstyle="round")
    if name == "home":
        cv.create_polygon(2, 9, 9, 2, 16, 9, fill="", **o); cv.create_rectangle(4, 9, 14, 16, **o)
    elif name == "key":
        cv.create_oval(2, 5, 10, 13, **o); cv.create_line(10, 9, 16, 9, **ln); cv.create_line(14, 9, 14, 12, **ln)
    elif name == "plus":
        cv.create_line(9, 3, 9, 15, **ln); cv.create_line(3, 9, 15, 9, **ln)
    elif name == "send":
        cv.create_polygon(2, 9, 16, 2, 11, 16, 9, 10, fill="", **o)
    elif name == "users":
        cv.create_oval(2, 3, 8, 9, **o); cv.create_arc(0, 10, 10, 20, start=0, extent=180, style="arc", **o)
        cv.create_oval(10, 5, 15, 10, **o); cv.create_arc(9, 12, 18, 21, start=0, extent=180, style="arc", **o)
    elif name == "search":
        cv.create_oval(2, 2, 12, 12, **o); cv.create_line(11, 11, 16, 16, **ln)
    elif name == "help":
        cv.create_text(9, 9, text="?", fill=col, font=(FONT, 12, "bold"))
    elif name == "grid":
        for x, y in ((2, 2), (10, 2), (2, 10), (10, 10)):
            cv.create_rectangle(x, y, x + 6, y + 6, **o)
    elif name == "theme":
        cv.create_oval(2, 2, 16, 16, **o); cv.create_arc(2, 2, 16, 16, start=90, extent=180, style="pieslice", fill=col, outline=col)
    elif name == "check":
        cv.create_line(3, 9, 7, 13, 15, 4, **ln, joinstyle="round")
    elif name == "clock":
        cv.create_oval(2, 2, 16, 16, **o); cv.create_line(9, 5, 9, 9, 12, 11, **ln, joinstyle="round")
    elif name == "alert":
        cv.create_polygon(9, 2, 16, 15, 2, 15, fill="", joinstyle="round", **o); cv.create_line(9, 7, 9, 11, **ln); cv.create_line(9, 13, 9, 13.5, **ln)
    elif name == "refresh":
        cv.create_arc(3, 3, 15, 15, start=70, extent=290, style="arc", **o); cv.create_polygon(10, 0.5, 15, 4, 9.5, 6.5, fill=col, outline=col)
    elif name == "copy":
        cv.create_rectangle(6, 2, 15, 11, **o); cv.create_rectangle(3, 6, 12, 16, fill=cv.cget("bg"), **o)
    elif name == "message":
        cv.create_polygon(2, 3, 16, 3, 16, 12, 9, 12, 5, 16, 5, 12, 2, 12, fill="", joinstyle="round", **o)
    elif name == "receipt":
        cv.create_polygon(4, 2, 14, 2, 14, 16, 12, 14, 9, 16, 6, 14, 4, 16, fill="", joinstyle="round", **o)
        cv.create_line(6.5, 6, 11.5, 6, **ln); cv.create_line(6.5, 9, 11.5, 9, **ln)
    elif name == "folder":
        cv.create_polygon(2, 4, 7, 4, 9, 6, 16, 6, 16, 15, 2, 15, fill="", joinstyle="round", **o)
    elif name == "trash":
        cv.create_line(3, 5, 15, 5, **ln); cv.create_line(7, 2.5, 11, 2.5, **ln); cv.create_polygon(5, 5, 13, 5, 12.3, 16, 5.7, 16, fill="", joinstyle="round", **o)
        cv.create_line(9, 8, 9, 13, **ln)
    elif name == "user":
        cv.create_oval(5, 2, 13, 10, **o); cv.create_arc(2, 11, 16, 24, start=0, extent=180, style="arc", **o)
    elif name == "arrow":
        cv.create_line(3, 9, 15, 9, **ln); cv.create_line(10, 4, 15, 9, 10, 14, **ln, joinstyle="round")
    elif name == "download":
        cv.create_line(9, 3, 9, 12, **ln); cv.create_line(5, 8, 9, 12, 13, 8, **ln, joinstyle="round"); cv.create_line(3, 15, 15, 15, **ln)
    elif name == "upload":
        cv.create_line(9, 12, 9, 3, **ln); cv.create_line(5, 7, 9, 3, 13, 7, **ln, joinstyle="round"); cv.create_line(3, 15, 15, 15, **ln)
    elif name == "lock":
        cv.create_rectangle(4, 8, 14, 16, **o); cv.create_arc(5, 2, 13, 13, start=0, extent=180, style="arc", **o)
    elif name == "bolt":
        cv.create_polygon(10, 1, 4, 10, 9, 10, 8, 17, 14, 7, 9, 7, fill="", joinstyle="round", **o)
    elif name == "calendar":
        cv.create_rectangle(2, 4, 16, 16, **o); cv.create_line(2, 8, 16, 8, **ln); cv.create_line(6, 2, 6, 5, **ln); cv.create_line(12, 2, 12, 5, **ln)
    elif name == "tag":
        cv.create_polygon(2, 2, 9, 2, 16, 9, 9, 16, 2, 9, fill="", joinstyle="round", **o); cv.create_oval(5, 5, 7, 7, **o)


class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.store = core.Store()
        self.title("Katuwang Keys - license codes")
        self.geometry("1060x720"); self.minsize(960, 660)
        self.tk.call("tk", "scaling", self.winfo_fpixels("1i") / 72.0)
        self.dark = self.store.root.joinpath("theme.txt").read_text().strip() == "dark" if self.store.root.joinpath("theme.txt").is_file() else False
        self.v_name, self.v_contact, self.v_note, self.v_payref = tk.StringVar(), tk.StringVar(), tk.StringVar(), tk.StringVar()
        self.v_plan, self.v_start, self.v_end = tk.StringVar(value="yearly"), tk.StringVar(value=date.today().isoformat()), tk.StringVar()
        self.v_paid, self.v_promo = tk.BooleanVar(value=True), tk.BooleanVar(value=False)
        self.v_promo_only = tk.BooleanVar(value=False)  # comply C13: My clients shows only those who said yes to promos
        self.v_search = tk.StringVar()  # My clients: filter the list by name
        self.sel_key = None  # My clients: key_id of the client whose panel is open (kept when the page is redrawn)
        self.k = max(1.0, self.winfo_fpixels("1i") / 96.0)  # screen scale, so table columns keep up with the text on a high-DPI screen
        self.v_from, self.v_to, self.v_promocode, self.v_price = tk.StringVar(value="1"), tk.StringVar(value=str(core.tiers.PERIODS_PER_YEAR)), tk.BooleanVar(value=False), tk.StringVar()
        self.v_dev1 = tk.StringVar()  # devlock S2: the Machine ID of the client's computer (a code works on exactly one, D2)
        self.v_feat = {k: tk.BooleanVar(value=True) for k in core.FEATURES}  # plan "features": what this code opens, ticked per sale
        self.renew_of = None  # devlock S5: key id of the code being renewed, so its move count carries forward (D3)
        self.terms = None
        self.summary = None
        self.last, self.sent, self.page, self.rows, self.last_terms = None, False, None, [], (None, None, None)
        self.last_moved = False
        self.note_job = None
        for v in (self.v_name, self.v_plan, self.v_price, self.v_end):
            v.trace_add("write", lambda *a: self.paint_summary())
        self.plan_changed()
        self.build_shell()
        self.show("guide" if not self.store.has_key() else "home")

    # ---------- theme + small widgets ----------
    @property
    def c(self):
        return DARK if self.dark else LIGHT

    def ibtn(self, parent, icon, text, cmd, kind="secondary", big=False, trail=False, **kw):
        """THE button of the app: a drawn icon and a text. kind: primary (gold), secondary, danger (red outline) or ghost.
        big = the one main button of a card; trail = icon after the text (for \"next\" buttons, with the arrow)."""
        c = self.c
        pbg = parent.cget("bg")
        bg, fg, edge, hover = dict(primary=(c["gold"], "#1E262C", c["gold"], c["gold_hi"]), secondary=(c["surface"], c["ink"], c["line"], c["surface2"]),
                                   danger=(c["surface"], c["red"], c["red"], mix(c["red"], c["surface"], .88)), ghost=(pbg, c["gold_text"], pbg, c["gold_soft"]))[kind]
        f = tk.Frame(parent, bg=bg, cursor="hand2", highlightthickness=1, highlightbackground=edge)
        inner = tk.Frame(f, bg=bg, cursor="hand2"); inner.pack(padx=kw.pop("padx", 20 if big else 12), pady=kw.pop("pady", 10 if big else 8))
        ic = tk.Canvas(inner, width=18, height=18, bg=bg, highlightthickness=0, cursor="hand2")
        tx = tk.Label(inner, text=text, bg=bg, fg=fg, font=(FONT, 11 if big else 10, "bold"), cursor="hand2")
        if trail:
            tx.pack(side="left"); ic.pack(side="left", padx=(8, 0))
        else:
            ic.pack(side="left", padx=(0, 8)); tx.pack(side="left")
        parts = (f, inner, ic, tx)

        def paint(over):
            for w in parts: w.configure(bg=hover if over else bg)
            f.configure(highlightbackground=c["soft"] if over and kind == "secondary" else edge)
            draw_icon(ic, icon, fg)
        paint(False)
        for w in parts:
            w.bind("<Enter>", lambda e: paint(True)); w.bind("<Leave>", lambda e: paint(False)); w.bind("<Button-1>", lambda e: cmd())
        return f

    def flow(self, parent, build, gap=10):
        """A row of buttons that wraps to a second line when the window is narrow, so none is ever cut off. build(frame) returns the widgets in order."""
        f = tk.Frame(parent, bg=parent.cget("bg"))
        items = build(f)

        def lay(_e=None):
            width = f.winfo_width()
            if width <= 1:
                return
            for it in items: it.grid_forget()
            row = col = used = 0
            for it in items:
                need = it.winfo_reqwidth() + gap
                if used and used + need > width:
                    row += 1; col = 0; used = 0
                it.grid(row=row, column=col, padx=(0, gap), pady=(0, 6), sticky="w")
                col += 1; used += need
        f.bind("<Configure>", lay)
        f.after_idle(lay)
        return f

    def tile_btn(self, parent, icon, text, cmd):
        """A small square button: icon on top, one word underneath."""
        c = self.c
        f = tk.Frame(parent, bg=c["surface"], cursor="hand2", highlightthickness=1, highlightbackground=c["line"])
        ic = tk.Canvas(f, width=18, height=18, bg=c["surface"], highlightthickness=0, cursor="hand2"); ic.pack(pady=(8, 2))
        tx = tk.Label(f, text=text, bg=c["surface"], fg=c["ink"], font=(FONT, 9, "bold"), cursor="hand2"); tx.pack(pady=(0, 8))
        parts = (f, ic, tx)

        def paint(over):
            for w in parts: w.configure(bg=c["surface2"] if over else c["surface"])
            f.configure(highlightbackground=c["gold"] if over else c["line"])
            draw_icon(ic, icon, c["gold_text"] if over else c["soft"])
        paint(False)
        for w in parts:
            w.bind("<Enter>", lambda e: paint(True)); w.bind("<Leave>", lambda e: paint(False)); w.bind("<Button-1>", lambda e: cmd())
        return f

    def switch(self, parent, on, cmd):
        """An on/off switch drawn on a canvas (green and knob on the right when on)."""
        c = self.c
        col = c["good"] if on else c["line"]
        cv = tk.Canvas(parent, width=40, height=22, bg=parent.cget("bg"), highlightthickness=0, cursor="hand2")
        cv.create_oval(1, 1, 21, 21, fill=col, outline=col); cv.create_oval(19, 1, 39, 21, fill=col, outline=col); cv.create_rectangle(11, 1, 29, 21, fill=col, outline=col)
        x = 21 if on else 3
        cv.create_oval(x, 3, x + 16, 19, fill="#FFFFFF", outline="#FFFFFF")
        cv.bind("<Button-1>", lambda e: cmd())
        return cv

    def stat_tile(self, parent, icon, value, text, color):
        """One number tile: a round icon badge, the number and what it counts."""
        c = self.c
        tint = mix(c[color], c["surface"], .84)
        f = tk.Frame(parent, bg=c["surface"], highlightthickness=1, highlightbackground=c["line"])
        badge = tk.Canvas(f, width=38, height=38, bg=c["surface"], highlightthickness=0); badge.pack(side="left", padx=(12, 10), pady=9)
        badge.create_oval(1, 1, 37, 37, fill=tint, outline=tint)
        inner = tk.Canvas(badge, width=18, height=18, bg=tint, highlightthickness=0); badge.create_window(19, 19, window=inner)
        draw_icon(inner, icon, c[color])
        box = tk.Frame(f, bg=c["surface"]); box.pack(side="left", fill="x", expand=True, padx=(0, 10))
        tk.Label(box, text=str(value), bg=c["surface"], fg=c["ink"], font=(FONT, 16, "bold"), anchor="w").pack(anchor="w")
        tk.Label(box, text=text, bg=c["surface"], fg=c["soft"], font=(FONT, 9), anchor="w").pack(anchor="w")
        return f

    def badge(self, parent, text, state="now"):
        """A round step number: now (gold), done (green with a tick) or todo (outlined). The same one on the stepper, the guide and the send page."""
        c = self.c
        cv = tk.Canvas(parent, width=26, height=26, bg=parent.cget("bg"), highlightthickness=0)
        fill, edge, fg = {"now": (c["gold"], c["gold"], "#1E262C"), "done": (c["good"], c["good"], c["on_good"]), "todo": (c["surface"], c["line"], c["soft"])}[state]
        cv.create_oval(2, 2, 24, 24, fill=fill, outline=edge, width=2)
        if state == "done":
            cv.create_line(8, 13, 12, 17, 19, 9, fill=fg, width=2, capstyle="round", joinstyle="round")
        else:
            cv.create_text(13, 13, text=text, fill=fg, font=(FONT, 10, "bold"))
        return cv

    def status_pill(self, parent, text, color, icon, wrap=0):
        """A tinted strip with an icon and a short sentence: every "this is fine / this needs you / this is wrong" message of the app. Pack it yourself."""
        c = self.c
        pbg = mix(c[color], parent.cget("bg"), .88)
        f = tk.Frame(parent, bg=pbg, highlightthickness=1, highlightbackground=mix(c[color], parent.cget("bg"), .55))
        row = tk.Frame(f, bg=pbg); row.pack(anchor="w", padx=10, pady=6)
        ic = tk.Canvas(row, width=18, height=18, bg=pbg, highlightthickness=0); ic.pack(side="left", padx=(0, 8)); draw_icon(ic, icon, c[color])
        tk.Label(row, text=text, bg=pbg, fg=c[color], font=(FONT, 10, "bold"), justify="left", anchor="w", **({"wraplength": wrap} if wrap else {})).pack(side="left")
        return f

    def card(self, parent, title=None, accent=None, dashed=False, icon=None):
        """A white card with a thin gold top edge (red for warnings), an optional icon + title. Returns the inner frame; place its .outer with pack or grid."""
        c = self.c
        bg = c["surface2"] if dashed else c["surface"]
        outer = tk.Frame(parent, bg=bg, highlightthickness=1, highlightbackground=c["line"])
        tk.Frame(outer, bg=accent or c["gold"], height=3).pack(fill="x")
        body = tk.Frame(outer, bg=bg, padx=18, pady=12); body.pack(fill="both", expand=True)
        body.outer = outer
        if title:
            row = tk.Frame(body, bg=bg); row.pack(anchor="w", pady=(0, 8))
            if icon:
                ic = tk.Canvas(row, width=18, height=18, bg=bg, highlightthickness=0); ic.pack(side="left", padx=(0, 8)); draw_icon(ic, icon, c["red"] if accent == c["red"] else c["gold_text"])
            self.label(row, title, 12, True).pack(side="left")
        return body

    def label(self, parent, text, size=11, bold=False, color=None, **kw):
        c = self.c
        return tk.Label(parent, text=text, bg=parent.cget("bg"), fg=c[color] if color else c["ink"], font=(FONT, size, "bold" if bold else "normal"),
                        anchor="w", justify="left", **kw)

    def autowrap(self, lab, host, pad=0):
        """Let a label's text wrap to the width of the frame it sits in, so nothing is cut off at any window size."""
        host.bind("<Configure>", lambda e: lab.configure(wraplength=max(120, e.width - pad)), add="+")

    def field(self, parent, label, var, hint=None, width=None):
        c = self.c
        box = tk.Frame(parent, bg=parent.cget("bg")); box.pack(fill="x", pady=(0, 8))
        self.label(box, label, 10, True).pack(anchor="w")
        e = tk.Entry(box, textvariable=var, relief="flat", bg=c["surface2"], fg=c["ink"], insertbackground=c["ink"], font=(FONT, 12),
                     highlightthickness=1, highlightbackground=c["line"], highlightcolor=c["gold"], **({"width": width} if width else {}))
        e.pack(fill="x", pady=(3, 0), ipady=4)
        if hint:
            self.label(box, hint, 9, color="soft").pack(anchor="w", pady=(2, 0))
        return e

    def textbox(self, parent, height, text="", editable=True):
        c = self.c
        t = tk.Text(parent, height=height, wrap="char", relief="flat", bg=c["surface2"], fg=c["ink"], insertbackground=c["ink"], font=(FONT, 11),
                    highlightthickness=1, highlightbackground=c["line"], highlightcolor=c["gold"], padx=10, pady=8)
        t.insert("1.0", text)
        if not editable:
            t.configure(state="disabled")
        return t

    def chip(self, parent, text, color="soft"):
        c = self.c
        return tk.Label(parent, text=text, bg=c["surface2"], fg=c[color], font=(FONT, 10), padx=10, pady=3, highlightthickness=1, highlightbackground=c["line"])

    def check(self, parent, text, var, command=None, state="normal"):
        """A drawn check box (gold with a tick when on), so it matches the switches and chips instead of the Windows default."""
        c = self.c
        bg, on_state = parent.cget("bg"), state == "normal"
        cur = "hand2" if on_state else "arrow"
        f = tk.Frame(parent, bg=bg, cursor=cur)
        cv = tk.Canvas(f, width=20, height=20, bg=bg, highlightthickness=0, cursor=cur); cv.pack(side="left", padx=(0, 8))
        tx = tk.Label(f, text=text, bg=bg, fg=c["ink"] if on_state else c["soft"], font=(FONT, 11), cursor=cur, anchor="w", justify="left"); tx.pack(side="left")

        def paint(*_):
            if not cv.winfo_exists():
                return
            on = bool(var.get()); cv.delete("all")
            edge, fill = (c["gold"], c["gold"]) if on and on_state else (c["soft"], c["surface2"]) if on_state else (c["line"], c["surface2"])
            cv.create_rectangle(2, 2, 18, 18, outline=edge, fill=fill, width=2)
            if on:
                cv.create_line(6, 10, 9, 14, 15, 6, fill="#1E262C" if on_state else c["soft"], width=2, capstyle="round", joinstyle="round")

        def toggle(_e=None):
            if on_state:
                var.set(not var.get()); paint()
                if command: command()
        paint()
        tid = var.trace_add("write", paint)

        def gone(e):
            if e.widget is f:
                try: var.trace_remove("write", tid)
                except tk.TclError: pass
        f.bind("<Destroy>", gone)
        for w in (f, cv, tx): w.bind("<Button-1>", toggle)
        return f

    def two(self, parent, weights=(1, 1)):
        """A row of equal-height columns that share the page width."""
        f = tk.Frame(parent, bg=parent.cget("bg"))
        for i, w in enumerate(weights):
            f.columnconfigure(i, weight=w, uniform="col")
        f.rowconfigure(0, weight=1)
        return f

    def put(self, body, i, last=False):
        body.outer.grid(row=0, column=i, sticky="nsew", padx=(0, 0 if last else 14))

    def copy(self, text, what):
        self.clipboard_clear(); self.clipboard_append(text); self.update()
        self.notice(f"Copied {what}. Paste it in your chat with the client.", "ok")

    def notice(self, text, kind="ok"):
        """A message that floats at the bottom of the window (it never pushes the page, so nothing gets cut off) and goes away by itself."""
        c = self.c
        if self.note_job:
            self.after_cancel(self.note_job); self.note_job = None
        for w in self.note_box.winfo_children():
            w.destroy()
        if not text:
            self.note_box.place_forget(); return
        edge = c["good"] if kind == "ok" else c["red"] if kind == "error" else c["gold"]
        f = tk.Frame(self.note_box, bg=c["surface"], highlightthickness=2, highlightbackground=edge, padx=16, pady=9); f.pack()
        row = tk.Frame(f, bg=c["surface"]); row.pack(anchor="w")
        ic = tk.Canvas(row, width=18, height=18, bg=c["surface"], highlightthickness=0); ic.pack(side="left", anchor="n", padx=(0, 10), pady=1)
        draw_icon(ic, "check" if kind == "ok" else "alert", edge)
        tk.Label(row, text=text, bg=c["surface"], fg=edge if kind != "ok" else c["ink"], font=(FONT, 11), anchor="w", justify="left", wraplength=620).pack(side="left")
        self.note_box.place(relx=0.5, rely=1.0, anchor="s", y=-14); self.note_box.lift()
        self.note_job = self.after(9000, lambda: self.notice(""))

    # ---------- shell: side panel, header band, one-screen page ----------
    def build_shell(self):
        for w in self.winfo_children():
            w.destroy()
        c = self.c
        self.configure(bg=c["bg"])
        side = tk.Frame(self, bg=c["side"], width=232); side.pack(side="left", fill="y"); side.pack_propagate(False)
        head = tk.Frame(side, bg=c["side"]); head.pack(fill="x", padx=18, pady=(18, 10))
        logo = tk.Canvas(head, width=42, height=42, bg=c["side"], highlightthickness=0); logo.pack(side="left")
        logo.create_oval(3, 3, 39, 39, outline=c["gold"], width=3); logo.create_oval(8, 8, 34, 34, outline=mix(c["gold"], c["side"], .6), width=1)
        logo.create_text(21, 21, text="K", fill=c["gold_hi"], font=(FONT, 15, "bold"))
        names = tk.Frame(head, bg=c["side"]); names.pack(side="left", padx=10)
        tk.Label(names, text="KATUWANG", bg=c["side"], fg="#FFFFFF", font=(FONT, 12, "bold")).pack(anchor="w")
        tk.Label(names, text="License Keys", bg=c["side"], fg=c["gold_hi"], font=(FONT, 9)).pack(anchor="w")
        self.nav = {}
        nav = tk.Frame(side, bg=c["side"]); nav.pack(fill="both", expand=True, padx=12)
        self.nav_section(nav, "OVERVIEW"); self.nav_item(nav, "home", "grid", "Dashboard"); self.nav_item(nav, "guide", "help", "How to use")
        self.nav_section(nav, "SELL A LICENSE")
        self.nav_item(nav, "key", "key", "Your key", "1"); self.nav_item(nav, "new", "plus", "Make a code", "2"); self.nav_item(nav, "send", "send", "Send it", "3")
        self.nav_section(nav, "MANAGE")
        self.nav_item(nav, "clients", "users", "My clients"); self.nav_item(nav, "check", "search", "Check a code")
        foot = tk.Frame(side, bg=c["side"]); foot.pack(fill="x", padx=12, pady=12)
        tk.Frame(foot, bg=c["side_active"], height=1).pack(fill="x", pady=(0, 8))
        self.nav_item(foot, "_theme", "theme", "Dark mode" if not self.dark else "Light mode")
        main = tk.Frame(self, bg=c["bg"]); main.pack(side="left", fill="both", expand=True)
        self.hero = tk.Canvas(main, height=HERO_H, bg=c["hero1"], highlightthickness=0); self.hero.pack(fill="x")
        self.hero.bind("<Configure>", lambda e: self.draw_hero())
        self.hero_text, self.help_btn = ("", ""), None
        self.body = tk.Frame(main, bg=c["bg"], padx=28, pady=14); self.body.pack(fill="both", expand=True)
        self.note_box = tk.Frame(main, bg=c["bg"])
        st = ttk.Style(self)
        try:
            st.theme_use("clam")
        except tk.TclError:
            pass
        row_h = tkfont.Font(family=FONT, size=10).metrics("linespace") + 16
        st.layout("Treeview", [("Treeview.treearea", {"sticky": "nswe"})])  # no frame around the list: the card is its frame
        st.configure("Treeview", background=c["surface"], fieldbackground=c["surface"], foreground=c["ink"], rowheight=row_h, borderwidth=0, font=(FONT, 10))
        st.configure("Treeview.Heading", background=c["surface2"], foreground=c["soft"], font=(FONT, 9, "bold"), borderwidth=0, relief="flat", padding=(10, 7))
        st.map("Treeview", background=[("selected", c["gold"])], foreground=[("selected", "#1E262C")])
        st.configure("TCombobox", fieldbackground=c["surface2"], background=c["surface"], foreground=c["ink"], arrowcolor=c["soft"], bordercolor=c["line"], lightcolor=c["line"], darkcolor=c["line"], padding=4)
        st.map("TCombobox", fieldbackground=[("readonly", c["surface2"])], foreground=[("readonly", c["ink"])], bordercolor=[("focus", c["gold"])])
        self.option_add("*TCombobox*Listbox.background", c["surface"]); self.option_add("*TCombobox*Listbox.foreground", c["ink"])
        self.option_add("*TCombobox*Listbox.selectBackground", c["gold"]); self.option_add("*TCombobox*Listbox.selectForeground", "#1E262C")
        st.configure("Vertical.TScrollbar", background=c["line"], troughcolor=c["bg"], borderwidth=0, arrowsize=0)

    def draw_hero(self):
        """The header band: a slate gradient, a gold line along the bottom and a faint crest on the right. Its height follows the font sizes (so the
        subtitle never touches the gold line on a high-DPI screen). Redrawn when the window changes size."""
        c, cv = self.c, self.hero
        cv.delete("all")
        line = lambda size, bold=False: tkfont.Font(family=FONT, size=size, weight="bold" if bold else "normal").metrics("linespace")  # noqa: E731
        top, eyebrow, title_h, sub_h = 12, line(8, True), line(20, True), line(10)
        h = top + eyebrow + title_h + 2 + sub_h + 14 + 3
        if int(cv.cget("height")) != h:
            cv.configure(height=h)
        self.hero_h = h
        w = max(cv.winfo_width(), 600)
        for x in range(0, w, 6):
            col = mix(c["hero1"], c["hero2"], x / w)
            cv.create_rectangle(x, 0, x + 6, h, fill=col, outline=col)
        for x in range(0, w, 6):
            col = mix(c["gold"], c["gold_hi"], x / w)
            cv.create_rectangle(x, h - 3, x + 6, h, fill=col, outline=col)
        ring = mix(c["gold"], c["hero2"], .72)
        cv.create_oval(w - 190, -28, w - 70, 92, outline=ring, width=3); cv.create_oval(w - 168, -6, w - 92, 70, outline=ring, width=1)
        title, sub = self.hero_text
        cv.create_text(28, top, text="KATUWANG KEYS", anchor="nw", fill=c["gold_hi"], font=(FONT, 8, "bold"))
        cv.create_text(28, top + eyebrow, text=title, anchor="nw", fill="#FFFFFF", font=(FONT, 20, "bold"))
        cv.create_text(28, top + eyebrow + title_h + 2, text=sub, anchor="nw", fill=c["side_ink"], font=(FONT, 10))
        if self.help_btn is not None:
            cv.create_window(w - 28, (h - 3) / 2, window=self.help_btn, anchor="e")

    def nav_section(self, parent, text):
        tk.Label(parent, text=text, bg=self.c["side"], fg=mix(self.c["side_ink"], self.c["side"], .35), font=(FONT, 8, "bold"), anchor="w").pack(fill="x", padx=8, pady=(14, 3))

    def nav_item(self, parent, key, icon, text, tail=None):
        c = self.c
        row = tk.Frame(parent, bg=c["side"], cursor="hand2"); row.pack(fill="x", pady=1)
        bar = tk.Frame(row, bg=c["side"], width=4); bar.pack(side="left", fill="y")
        ic = tk.Canvas(row, width=18, height=18, bg=c["side"], highlightthickness=0); ic.pack(side="left", padx=(10, 10), pady=9)
        tl = None
        if tail:  # the step number (1, 2, 3), packed first so the text cannot push it out
            tl = tk.Label(row, text=tail, bg=c["side"], fg=mix(c["side_ink"], c["side"], .4), font=(FONT, 9, "bold")); tl.pack(side="right", padx=(0, 14))
        tx = tk.Label(row, text=text, bg=c["side"], fg=c["side_ink"], font=(FONT, 11), anchor="w"); tx.pack(side="left", fill="x", expand=True)
        self.nav[key] = (row, bar, ic, tx)
        def paint(on=False, hover=False):
            bg = c["side_active"] if on else c["side_hover"] if hover else c["side"]
            for w in (row, tx, ic) + ((tl,) if tl else ()): w.configure(bg=bg)
            bar.configure(bg=c["gold"] if on else bg)
            tx.configure(fg="#FFFFFF" if on or hover else c["side_ink"], font=(FONT, 11, "bold" if on else "normal"))
            if tl: tl.configure(fg=c["gold_hi"] if on else mix(c["side_ink"], bg, .4))
            draw_icon(ic, icon, c["gold_hi"] if on else "#FFFFFF" if hover else c["side_ink"])
        paint()
        for w in (row, ic, tx, bar) + ((tl,) if tl else ()):
            w.bind("<Enter>", lambda e: paint(self.page == key, True)); w.bind("<Leave>", lambda e: paint(self.page == key))
            w.bind("<Button-1>", lambda e: self.toggle_theme() if key == "_theme" else self.show(key))
        row.paint = paint

    def toggle_theme(self):
        self.dark = not self.dark
        try:
            self.store.root.mkdir(parents=True, exist_ok=True); (self.store.root / "theme.txt").write_text("dark" if self.dark else "light")
        except OSError:
            pass
        page = self.page; self.build_shell(); self.show(page)

    def show(self, page):
        c = self.c
        self.page = page
        self.notice("")
        for key, parts in self.nav.items():
            if key != "_theme": parts[0].paint(key == page)
        for w in self.body.winfo_children():
            w.destroy()
        if self.help_btn is not None:
            self.help_btn.destroy(); self.help_btn = None
        title, sub = TITLES[page]
        if page == "home":
            sub = date.today().strftime("%A, %B %d, %Y").replace(" 0", " ")
        self.hero_text = (title, sub)
        if page != "guide":
            self.help_btn = self.ibtn(self.hero, "help", "How to use", lambda: self.show("guide"), "secondary", padx=12, pady=5)
        self.draw_hero()
        if page in ("key", "new", "send"):
            self.stepper(self.body)
        getattr(self, "page_" + page)(self.body)

    def stepper(self, parent):
        c = self.c
        row = tk.Frame(parent, bg=c["bg"]); row.pack(fill="x", pady=(0, 12))
        done = {"key": self.store.has_key(), "new": self.last is not None, "send": self.sent}
        for i, (key, text) in enumerate((("key", "Your key"), ("new", "Make a code"), ("send", "Send it"))):
            now = self.page == key
            f = tk.Frame(row, bg=c["surface"] if now else c["bg"], highlightthickness=1, highlightbackground=c["line"] if now else c["bg"], cursor="hand2", padx=8, pady=4)
            f.pack(side="left")
            dot = self.badge(f, str(i + 1), "now" if now else "done" if done[key] else "todo"); dot.pack(side="left")
            tx = tk.Label(f, text=text, bg=f.cget("bg"), fg=c["ink"] if now else c["soft"], font=(FONT, 11, "bold" if now else "normal")); tx.pack(side="left", padx=(8, 4))
            for w in (f, dot, tx): w.bind("<Button-1>", lambda e, k=key: self.show(k))
            if i < 2:
                tk.Frame(row, bg=c["good"] if done[key] else c["line"], width=28, height=2).pack(side="left", padx=6)

    # ---------- pages ----------
    def page_home(self, p):
        c = self.c
        if not self.store.has_key():
            card = self.card(p, "Welcome. Let us set up your key first", icon="key")
            card.outer.pack(fill="x")
            self.label(card, "Your key is the secret that makes your license codes real. You make it once, on this PC, and back it up.", 11, color="soft", wraplength=620).pack(anchor="w", pady=(0, 12))
            self.ibtn(card, "key", "Make my key", lambda: self.show("key"), "primary", big=True).pack(anchor="w")
            return
        rows = sorted((r for r in self.store.clients() if not r.get("moved_to")), key=lambda r: r.get("expires", ""))  # a line that was moved is replaced by its newer line
        lefts = [core.days_left(r) for r in rows]
        working = sum(1 for x in lefts if x is not None and x >= 0)
        soon = [(r, x) for r, x in zip(rows, lefts) if x is not None and x <= 30]
        tiles = tk.Frame(p, bg=c["bg"]); tiles.pack(fill="x", pady=(0, 14))
        data = (("users", len(rows), "Clients", "gold_text"), ("check", working, "Working now", "good"), ("clock", sum(1 for _, x in soon if x >= 0), "Ending in 30 days", "gold_text"),
                ("tag", self.store.promo_left(), f"Promo codes left of {core.PROMO_SLOTS}", "gold_text"))
        for i, (icon, v, t, col) in enumerate(data):
            tiles.columnconfigure(i, weight=1, uniform="stat")
            self.stat_tile(tiles, icon, v, t, col).grid(row=0, column=i, sticky="nsew", padx=(0, 0 if i == 3 else 10))
        cols = self.two(p, (2, 3)); cols.pack(fill="both", expand=True)
        a = self.card(cols, "Quick actions", icon="bolt"); self.put(a, 0)
        self.ibtn(a, "plus", "Make a code", lambda: self.show("new"), "primary", big=True).pack(fill="x", pady=(0, 8))
        self.ibtn(a, "refresh", "Renew a client", lambda: self.show("clients"), "secondary").pack(fill="x", pady=(0, 8))
        self.ibtn(a, "search", "Check a code", lambda: self.show("check"), "secondary").pack(fill="x")
        late = any(x < 0 for _, x in soon)
        b = self.card(cols, "Needs your attention", accent=c["red"] if late else None, icon="alert" if late else "clock"); self.put(b, 1, True)
        if not soon:
            if rows:
                self.status_pill(b, "Nobody needs a renewal in the next 30 days.", "good", "check").pack(anchor="w", pady=2)
            else:
                self.label(b, "No clients yet. Codes you make appear here.", 11, color="soft").pack(anchor="w", pady=4)
        for r, x in sorted(soon, key=lambda t: t[1])[:5]:
            line = tk.Frame(b, bg=c["surface"]); line.pack(fill="x", pady=3)
            self.label(line, r.get("name", ""), 11, True).pack(side="left")
            word, col = ("ended " + str(-x) + " day(s) ago", "red") if x < 0 else ("ends today", "gold_text") if x == 0 else (f"{x} day(s) left", "gold_text")
            self.label(line, "  " + word, 10, color=col).pack(side="left")
            self.ibtn(line, "refresh", "Renew", lambda r=r: self.renew_row(r), "ghost", padx=8, pady=2).pack(side="right")

    def page_guide(self, p):
        c = self.c
        grid = tk.Frame(p, bg=c["bg"]); grid.pack(fill="x")
        for col in (0, 1):
            grid.columnconfigure(col, weight=1, uniform="g")
        for i, (head, text) in enumerate(GUIDE):
            card = self.card(grid)
            card.outer.grid(row=i // 2, column=i % 2, sticky="nsew", padx=(0, 12) if i % 2 == 0 else 0, pady=(0, 8))
            r = tk.Frame(card, bg=c["surface"]); r.pack(fill="x")
            self.badge(r, str(i + 1), "now").pack(side="left", anchor="n", padx=(0, 12))
            t = tk.Frame(r, bg=c["surface"]); t.pack(side="left", fill="x", expand=True)
            self.label(t, head, 12, True).pack(anchor="w")
            body = self.label(t, text, 10, color="soft", wraplength=260); body.pack(anchor="w", pady=(2, 0))
            self.autowrap(body, t)
        warn = self.card(p, "Keep these safe", accent=c["red"], icon="lock"); warn.outer.pack(fill="x")
        row = tk.Frame(warn, bg=c["surface"]); row.pack(fill="x")
        go = "key" if not self.store.has_key() else "new"
        self.ibtn(row, "arrow", "Start: " + ("make my key" if go == "key" else "make a code"), lambda: self.show(go), "primary", big=True, trail=True).pack(side="right", anchor="s", padx=(16, 0))
        rules = tk.Frame(row, bg=c["surface"]); rules.pack(side="left", fill="x", expand=True)
        for rule in RULES:
            w = self.label(rules, "•  " + rule, 10, wraplength=480); w.pack(anchor="w", pady=1); self.autowrap(w, rules, 8)

    def page_key(self, p):
        c = self.c
        cols = self.two(p, (3, 2)); cols.pack(fill="both", expand=True)
        card = self.card(cols); self.put(card, 0)
        if not self.store.has_key():
            self.label(card, "You have no key yet", 14, True).pack(anchor="w")
            w = self.label(card, "Press the button once. It makes your secret key on this PC. Already made one with the old keygen.py? Choose \"I already have a key\".", 11, color="soft", wraplength=420)
            w.pack(anchor="w", pady=(4, 14)); self.autowrap(w, card)
            self.ibtn(card, "key", "Make my key", self.make_key, "primary", big=True).pack(anchor="w", pady=(0, 8))
            self.ibtn(card, "upload", "I already have a key", self.import_key, "secondary").pack(anchor="w")
        else:
            try:
                pub = self.store.public_hex()
            except (ValueError, OSError) as e:
                self.status_pill(card, f"The key file could not be read: {e}", "red", "alert", wrap=420).pack(anchor="w"); return
            self.status_pill(card, "Your key is ready", "good", "check").pack(anchor="w")
            w = self.label(card, "Your PUBLIC key (safe to share). It goes into the Katuwang build so the app can check your codes.", 11, color="soft", wraplength=420)
            w.pack(anchor="w", pady=(8, 8)); self.autowrap(w, card)
            box = self.textbox(card, 3, pub, False); box.pack(fill="x")
            bar = self.flow(card, lambda f: [self.ibtn(f, "copy", "Copy public key", lambda: self.copy(pub, "the public key"), "secondary"),
                                              self.ibtn(f, "download", "Back up private key", self.backup, "primary")])
            bar.pack(fill="x", pady=(12, 0))
        warn = self.card(cols, "Keep these safe", accent=c["red"], icon="lock"); self.put(warn, 1, True)
        for rule in RULES[:2]:
            w = self.label(warn, "•  " + rule, 10, wraplength=280); w.pack(anchor="w", pady=3); self.autowrap(w, warn, 8)
        if self.store.has_key():
            self.ibtn(p, "arrow", "Next: make a code", lambda: self.show("new"), "primary", trail=True).pack(anchor="e", pady=(12, 0))

    def plan_key(self):
        return self.v_plan.get() if self.v_plan.get() in core.PLANS else "yearly"

    def periods(self):
        return int(self.v_from.get()), int(self.v_to.get())

    def plan_changed(self):
        plan = self.plan_key()
        if plan == "periods" and self.periods()[0] > self.periods()[1]:
            self.v_to.set(self.v_from.get()) if self.last_changed == "from" else self.v_from.set(self.v_to.get())
        if plan != "yearly":
            self.v_promocode.set(False)
        try:
            self.v_end.set(core.Store.end_for(plan, date.fromisoformat(self.v_start.get().strip()), self.periods()).isoformat())
        except ValueError:
            pass
        price = core.Store.price(plan, self.periods(), self.v_promocode.get())
        self.v_price.set("" if price is None else ("Free" if price == 0 else f"PHP {price}"))
        if self.terms is not None and self.terms.winfo_exists():
            self.paint_terms()

    last_changed = "from"

    def paint_terms(self):
        """Show the term choice only for Terms and the promo box only for School year. The row keeps its height, so nothing jumps."""
        plan = self.plan_key()
        for w in (self.q_row, self.promo_row):
            w.pack_forget()
        if plan == "periods":
            self.q_row.pack(anchor="w")
        if plan == "yearly":
            self.promo_row.pack(anchor="w")

    def tile_price(self, k):
        price = core.Store.price(k, (1, 1) if k == "periods" else (1, core.tiers.PERIODS_PER_YEAR), False)
        return "" if price is None else "Free" if price == 0 else (f"from PHP {price}" if k == "periods" else f"PHP {price}")

    def page_new(self, p):
        c = self.c
        bar = tk.Frame(p, bg=c["bg"]); bar.pack(side="bottom", fill="x", pady=(12, 0))
        self.ibtn(bar, "key", "Make the code", self.do_issue, "primary", big=True).pack(side="right")
        self.summary = tk.Label(bar, text="", bg=c["bg"], fg=c["soft"], font=(FONT, 10), anchor="w"); self.summary.pack(side="left")
        cols = self.two(p, (1, 1)); cols.pack(fill="both", expand=True)
        a = self.card(cols, "Who is it for?", icon="user"); self.put(a, 0)
        self.field(a, "Client name", self.v_name, "Shown inside Katuwang (\"Licensed to ...\").")
        self.field(a, "Phone or Messenger", self.v_contact, "Only for you. It is never put in the code.")
        self.field(a, "Note (only for you)", self.v_note)
        self.field(a, "Paid by and reference", self.v_payref, "For the receipt, for example: GCash ref 1234 567 890.")
        for var, text in ((self.v_paid, "Payment received"), (self.v_promo, "OK to send promos and renewal reminders")):
            self.check(a, text, var).pack(anchor="w", pady=1)
        d = self.card(a, "Which computer?", icon="user")
        d.outer.pack(fill="x", pady=(10, 0))
        self.field(d, "Machine ID", self.v_dev1, "Copy it from the client's request: KTM-XXXXX-XXXXX-XXXXX-XXXXX. The code works on this one computer only.")
        f = self.card(a, "What does this code open?", icon="grid")
        f.outer.pack(fill="x", pady=(10, 0))
        for k in core.FEATURES:
            self.check(f, core.FEATURE_LABEL[k], self.v_feat[k]).pack(anchor="w", pady=1)
        self.label(f, "Saved inside the code. You never need a new build to sell a different set.", 9, color="soft").pack(anchor="w", pady=(4, 0))
        b = self.card(cols, "Which plan, and for how long?", icon="calendar"); self.put(b, 1, True)
        tiles = tk.Frame(b, bg=c["surface"]); tiles.pack(fill="x", pady=(0, 10))
        self.plan_tiles = {}
        for i, k in enumerate(core.SELL_PLANS):
            tiles.columnconfigure(i, weight=1, uniform="t")
            t = tk.Frame(tiles, cursor="hand2", highlightthickness=2, padx=8, pady=7); t.grid(row=0, column=i, sticky="nsew", padx=(0, 0 if i == len(core.SELL_PLANS) - 1 else 6))
            n = tk.Label(t, text=PLAN_TILE[k][0], font=(FONT, 11, "bold")); n.pack(anchor="w")
            s = tk.Label(t, text=PLAN_TILE[k][1], font=(FONT, 9)); s.pack(anchor="w")
            pr = tk.Label(t, text=self.tile_price(k), font=(FONT, 9, "bold")); pr.pack(anchor="w")
            for w in (t, n, s, pr):
                w.bind("<Button-1>", lambda e, k=k: (self.v_plan.set(k), self.plan_changed(), self.paint_plans()))
            self.plan_tiles[k] = (t, n, s, pr)
        self.paint_plans()
        self.terms = tk.Frame(b, bg=c["surface"], height=30); self.terms.pack(fill="x"); self.terms.pack_propagate(False)
        self.q_row = tk.Frame(self.terms, bg=c["surface"])
        terms = [str(n) for n in range(1, core.tiers.PERIODS_PER_YEAR + 1)]
        self.label(self.q_row, "Terms from", 10, True).pack(side="left", padx=(0, 6))
        cf = ttk.Combobox(self.q_row, textvariable=self.v_from, values=terms, width=3, state="readonly"); cf.pack(side="left", padx=(0, 12))
        self.label(self.q_row, "to", 10, True).pack(side="left", padx=(0, 6))
        ct = ttk.Combobox(self.q_row, textvariable=self.v_to, values=terms, width=3, state="readonly"); ct.pack(side="left")
        cf.bind("<<ComboboxSelected>>", lambda e: (setattr(self, "last_changed", "from"), self.plan_changed()))
        ct.bind("<<ComboboxSelected>>", lambda e: (setattr(self, "last_changed", "to"), self.plan_changed()))
        self.promo_row = tk.Frame(self.terms, bg=c["surface"])
        self.check(self.promo_row, f"Promo price (first {core.PROMO_SLOTS} buyers). Left: {self.store.promo_left()}", self.v_promocode, self.plan_changed,
                   "normal" if self.store.promo_left() else "disabled").pack(side="left")
        pricebox = tk.Frame(b, bg=c["gold_soft"], highlightthickness=1, highlightbackground=c["gold"], padx=14, pady=6); pricebox.pack(fill="x", pady=(0, 10))
        self.label(pricebox, "Price", 9, color="soft").pack(anchor="w")
        pl = self.label(pricebox, "", 20, True, "gold_text"); pl.configure(textvariable=self.v_price); pl.pack(anchor="w")
        dates = tk.Frame(b, bg=c["surface"]); dates.pack(fill="x")
        dates.columnconfigure(0, weight=1, uniform="d"); dates.columnconfigure(1, weight=1, uniform="d")
        s = tk.Frame(dates, bg=c["surface"]); s.grid(row=0, column=0, sticky="ew", padx=(0, 12)); e1 = self.field(s, "Starts on", self.v_start, "Year-month-day", 12)
        e1.bind("<FocusOut>", lambda e: self.plan_changed())
        s2 = tk.Frame(dates, bg=c["surface"]); s2.grid(row=0, column=1, sticky="ew"); self.field(s2, "Ends on", self.v_end, "Fills itself. You can change it.", 12)
        self.plan_changed()
        self.paint_summary()

    def paint_summary(self):
        if self.page != "new" or self.summary is None or not self.summary.winfo_exists():
            return
        who = self.v_name.get().strip() or "the client"
        self.summary.configure(text=f"{core.PLAN_LABEL[self.plan_key()]} for {who}  ·  ends {self.v_end.get() or '-'}")

    def paint_plans(self):
        c = self.c
        for k, (t, n, s, pr) in self.plan_tiles.items():
            on = k == self.plan_key()
            bg = c["gold"] if on else c["surface2"]
            t.configure(bg=bg, highlightbackground=c["gold"] if on else c["line"])
            n.configure(bg=bg, fg="#1E262C" if on else c["ink"]); s.configure(bg=bg, fg="#1E262C" if on else c["soft"]); pr.configure(bg=bg, fg="#1E262C" if on else c["gold_text"])

    def parse_day(self, text, label):
        try:
            return date.fromisoformat(text.strip())
        except ValueError:
            raise ValueError(f"{label} must look like 2027-12-31.")

    def do_issue(self):
        try:
            start, end = self.parse_day(self.v_start.get(), "The start date"), self.parse_day(self.v_end.get(), "The end date")
            plan = self.plan_key()
            periods = self.periods() if plan == "periods" else None
            devices = core.parse_devices(self.v_dev1.get())
            if not devices:
                raise ValueError("Paste the client's Machine ID first (from their request). Katuwang refuses a code that is not tied to a computer.")
            code, fname = self.store.issue(self.v_name.get(), plan, start, end, self.v_contact.get(), self.v_paid.get(), self.v_promo.get(), self.v_note.get(),
                                           periods=periods, promo=self.v_promocode.get() and plan == "yearly",
                                           features=[k for k in core.FEATURES if self.v_feat[k].get()], pay_ref=self.v_payref.get(), devices=devices, carry_from=self.renew_of)
        except (ValueError, OSError) as e:
            self.notice(str(e), "error"); return
        self.last, self.sent, self.last_moved = (self.v_name.get().strip(), plan, end.isoformat(), code, fname), False, False
        row = self.store.clients()[-1]
        self.last_terms = (row.get("school_year") or None, row.get("periods") or None, core.features_of(row.get("features")))
        self.v_promocode.set(False); self.v_payref.set(""); self.v_dev1.set(""); self.renew_of = None  # the next client has another computer
        self.show("send")
        self.notice(f"The code is made and saved as {fname}. It is also in My clients.", "ok")

    def page_send(self, p):
        c = self.c
        if not self.last:
            card = self.card(p, dashed=True); card.outer.pack(fill="x")
            self.label(card, "No code yet", 14, True).pack(anchor="w")
            self.label(card, "Make a code first. It appears here, ready to send.", 11, color="soft").pack(anchor="w", pady=(2, 12))
            self.ibtn(card, "plus", "Make a code", lambda: self.show("new"), "primary").pack(anchor="w"); return
        name, plan, end, code, _ = self.last
        def buttons(f):
            out = [self.ibtn(f, "message", "Copy message", self.copy_message, "primary"),
                   self.ibtn(f, "key", "Copy code", lambda: self.copy_sent(code, "the code"), "secondary"),
                   self.ibtn(f, "download", "Save .lic file", self.save_lic, "secondary")]
            if plan in ("yearly", "periods"):
                out.append(self.ibtn(f, "receipt", "Copy receipt", lambda: self.copy_receipt(self.store.clients()[-1]), "secondary"))
            return out + [self.ibtn(f, "plus", "Make another code", lambda: self.show("new"), "ghost")]
        self.flow(p, buttons).pack(side="bottom", fill="x", pady=(10, 0))
        cols = self.two(p, (3, 2)); cols.pack(fill="both", expand=True)
        card = self.card(cols, "The code is ready", icon="check"); self.put(card, 0)
        row = tk.Frame(card, bg=c["surface"]); row.pack(anchor="w", pady=(0, 10))
        for t in (name, core.PLAN_LABEL[plan], *(["SY " + self.last_terms[0]] if self.last_terms[0] else []), "Ends " + end):
            self.chip(row, t, "ink").pack(side="left", padx=(0, 6))
        box = self.textbox(card, 6, code, False); box.pack(fill="both", expand=True)
        how = self.card(cols, "What your client does", icon="user"); self.put(how, 1, True)
        for i, t in enumerate(("Open Katuwang and choose License (bottom of the left menu).", "Paste the code, or press Load .lic file.", "Press Activate. The name and end date appear."), 1):
            r = tk.Frame(how, bg=c["surface"]); r.pack(fill="x", pady=5)
            self.badge(r, str(i), "now").pack(side="left", anchor="n", padx=(0, 10))
            w = self.label(r, t, 10, color="soft", wraplength=240); w.pack(side="left", fill="x", expand=True); self.autowrap(w, r, 48)

    def copy_sent(self, text, what):
        self.sent = True; self.copy(text, what)

    def copy_message(self):
        name, plan, end, code, _ = self.last
        self.copy_sent(core.message_for(name, plan, end, code, *self.last_terms, moved=self.last_moved), "the message")

    def copy_receipt(self, row):
        """Copies the receipt text (and saves the file again, so a change in private/receipt.json shows). Works for old sales too."""
        if not row:
            return
        if row.get("plan") not in ("yearly", "periods"):
            self.notice("A free trial has no receipt.", "warn"); return
        try:
            fname = self.store.save_receipt(row["key_id"])
            self.copy((self.store.receipts / fname).read_text(encoding="utf-8"), "the receipt")
        except (ValueError, OSError) as e:
            self.notice(str(e), "error")

    def save_lic(self):
        path = filedialog.asksaveasfilename(defaultextension=".lic", filetypes=[("Katuwang license", "*.lic")], initialfile="Katuwang.lic")
        if path:
            with open(path, "w", encoding="ascii") as fh:
                fh.write(self.last[3] + "\n")
            self.sent = True; self.notice("Saved. Send the file; the client presses Load .lic file in Katuwang.", "ok")

    PLAN_SHORT = {"trial": "Trial", "periods": "Terms", "yearly": "School year", "monthly": "Monthly", "school": "School year"}

    def client_status(self, r):
        """One client's state as (short text for the list, sentence for the panel, colour name, list tag)."""
        if self.store.is_erased(r):
            return "Erased", "Erased. Personal details are deleted", "soft", "erased"
        if r.get("moved_to"):
            return "Moved", f"Moved to a new computer (see {r['moved_to']})", "soft", "erased"
        x = core.days_left(r)
        if x is None:
            return "", "No end date", "soft", ""
        if x < 0:
            return "Ended", f"Ended {-x} day{'s' if x != -1 else ''} ago", "red", "ended"
        if x == 0:
            return "Today", "Ends today", "gold_text", "soon"
        if x <= 30:
            return f"{x} days", f"Ends in {x} day{'s' if x != 1 else ''}", "gold_text", "soon"
        return f"{x} days", f"Working, {x} days left", "good", ""

    def page_clients(self, p):
        """My clients: the numbers on top, a search bar, the list on the left and the open client's actions on the right (grouped, with icons)."""
        c = self.c
        self.everyone = sorted(self.store.clients(), key=lambda r: r.get("expires", ""))
        if not self.everyone:
            card = self.card(p, dashed=True); card.outer.pack(fill="x")
            self.label(card, "No clients yet", 14, True).pack(anchor="w")
            self.label(card, "Every code you make is saved here, so you can renew it or send it again.", 11, color="soft").pack(anchor="w", pady=(2, 12))
            self.ibtn(card, "plus", "Make a code", lambda: self.show("new"), "primary").pack(anchor="w")
            return
        lefts = [core.days_left(r) for r in self.everyone]
        due = len(self.store.due_for_erasure())
        data = [("users", len(self.everyone), "Clients", "gold_text"), ("check", sum(1 for x in lefts if x is not None and x >= 0), "Working now", "good"),
                ("clock", sum(1 for x in lefts if x is not None and 0 <= x <= 30), "Ending in 30 days", "gold_text"), ("alert", sum(1 for x in lefts if x is not None and x < 0), "Ended", "red")]
        if due:
            data.append(("trash", due, "Past keep date: erase", "red"))
        tiles = tk.Frame(p, bg=c["bg"]); tiles.pack(fill="x", pady=(0, 12))
        for i, (icon, v, t, col) in enumerate(data):
            tiles.columnconfigure(i, weight=1, uniform="stat")
            self.stat_tile(tiles, icon, v, t, col).grid(row=0, column=i, sticky="nsew", padx=(0, 0 if i == len(data) - 1 else 10))

        bar = tk.Frame(p, bg=c["bg"]); bar.pack(fill="x", pady=(0, 10))
        box = tk.Frame(bar, bg=c["surface"], highlightthickness=1, highlightbackground=c["line"]); box.pack(side="left")
        mag = tk.Canvas(box, width=18, height=18, bg=c["surface"], highlightthickness=0); mag.pack(side="left", padx=(10, 2)); draw_icon(mag, "search", c["soft"])
        entry = tk.Entry(box, textvariable=self.v_search, relief="flat", bg=c["surface"], fg=c["ink"], insertbackground=c["ink"], font=(FONT, 11), width=24, highlightthickness=0)
        entry.pack(side="left", ipady=6, padx=(0, 8))
        self.hint = tk.Label(box, text="Search by name", bg=c["surface"], fg=c["soft"], font=(FONT, 11), cursor="xterm")
        self.hint.bind("<Button-1>", lambda e: entry.focus_set())
        entry.bind("<FocusIn>", lambda e: box.configure(highlightbackground=c["gold"])); entry.bind("<FocusOut>", lambda e: box.configure(highlightbackground=c["line"]))
        for ev in ("<KeyRelease>", "<<Paste>>", "<<Cut>>"):
            entry.bind(ev, lambda e: self.after_idle(self.fill_tree))
        chip = tk.Frame(bar, cursor="hand2", highlightthickness=1); chip.pack(side="left", padx=10)
        chip_ic = tk.Canvas(chip, width=18, height=18, highlightthickness=0, cursor="hand2"); chip_ic.pack(side="left", padx=(10, 6), pady=7)
        chip_tx = tk.Label(chip, text="Promo OK only", font=(FONT, 10, "bold"), cursor="hand2"); chip_tx.pack(side="left", padx=(0, 12))
        self.promo_chip = (chip, chip_ic, chip_tx)
        for w in self.promo_chip:
            w.bind("<Button-1>", lambda e: (self.v_promo_only.set(not self.v_promo_only.get()), self.fill_tree()))
        self.ibtn(bar, "folder", "Open folder", self.open_folder, "ghost", padx=8, pady=4).pack(side="right")
        self.count_lbl = self.label(bar, "", 10, color="soft"); self.count_lbl.pack(side="right", padx=10)

        main = tk.Frame(p, bg=c["bg"]); main.pack(fill="both", expand=True)
        main.columnconfigure(0, weight=1); main.columnconfigure(1, weight=0, minsize=int(284 * self.k)); main.rowconfigure(0, weight=1)
        card = self.card(main); card.outer.grid(row=0, column=0, sticky="nsew", padx=(0, 14)); card.configure(padx=0, pady=0)
        self.tree = ttk.Treeview(card, columns=("name", "plan", "expires", "left"), show="headings", selectmode="browse", height=6)
        sb = ttk.Scrollbar(card, orient="vertical", command=self.tree.yview); self.tree.configure(yscrollcommand=sb.set)
        for col, t, w in (("name", "Name", 170), ("plan", "Plan", 90), ("expires", "Ends on", 90), ("left", "Days left", 74)):
            self.tree.heading(col, text=t, anchor="w"); self.tree.column(col, width=int(w * self.k), minwidth=int(40 * self.k), anchor="w", stretch=True)
        self.tree.tag_configure("erased", foreground=c["soft"]); self.tree.tag_configure("ended", foreground=c["red"]); self.tree.tag_configure("soon", foreground=c["gold_text"])
        sb.pack(side="right", fill="y"); self.tree.pack(side="left", fill="both", expand=True)
        self.empty = tk.Label(card, text="No client matches.", bg=c["surface"], fg=c["soft"], font=(FONT, 11))
        self.tree.bind("<<TreeviewSelect>>", self.on_pick)
        self.side = self.card(main); self.side.outer.grid(row=0, column=1, sticky="nsew")
        self.fill_tree()

    def fill_tree(self):
        """Fill the list from the search box and the Promo OK only chip, and keep the same client open if it is still there."""
        c = self.c
        q = self.v_search.get().strip().lower()
        rows = [r for r in self.everyone if (not self.v_promo_only.get() or (r.get("promo_ok") == "Y" and not self.store.is_erased(r))) and q in str(r.get("name", "")).lower()]
        self.rows = rows
        if q:
            self.hint.place_forget()
        else:
            self.hint.place(x=34, rely=.5, anchor="w")
        on = self.v_promo_only.get()
        chip, chip_ic, chip_tx = self.promo_chip
        for w in self.promo_chip: w.configure(bg=c["gold_soft"] if on else c["surface"])
        chip.configure(highlightbackground=c["gold"] if on else c["line"]); chip_tx.configure(fg=c["gold_text"] if on else c["ink"])
        draw_icon(chip_ic, "check" if on else "tag", c["gold_text"] if on else c["soft"])
        self.count_lbl.configure(text=f"Showing {len(rows)} of {len(self.everyone)}")
        self.tree.delete(*self.tree.get_children())
        for i, r in enumerate(rows):
            short, _, _, tag = self.client_status(r)
            self.tree.insert("", "end", iid=str(i), tags=(tag,) if tag else (), values=(r.get("name"), self.PLAN_SHORT.get(r.get("plan"), r.get("plan") or ""), r.get("expires") or "", short))
        if rows:
            keep = next((i for i, r in enumerate(rows) if r.get("key_id") == self.sel_key), 0)
            self.tree.selection_set(str(keep)); self.tree.focus(str(keep)); self.tree.see(str(keep))
            self.empty.place_forget()
        else:
            self.empty.place(relx=.5, rely=.35, anchor="center"); self.empty.lift()
        self.on_pick()

    def on_pick(self, _event=None):
        sel = self.tree.selection()
        if sel:
            self.sel_key = self.rows[int(sel[0])].get("key_id")
        self.paint_detail()

    def paint_detail(self):
        """The right-hand panel: who is selected, how long they have, and every action for that client."""
        c, side = self.c, self.side
        bg, wrap = c["surface"], int(226 * self.k)
        for w in side.winfo_children():
            w.destroy()
        sel = self.tree.selection()
        r = self.rows[int(sel[0])] if sel else None
        if r is None:
            ic = tk.Canvas(side, width=18, height=18, bg=bg, highlightthickness=0); ic.pack(anchor="w", pady=(6, 6)); draw_icon(ic, "user", c["soft"])
            self.label(side, "Pick a client", 13, True).pack(anchor="w")
            self.label(side, "Click a name in the list to renew it, copy the code or message, or change what they agreed to.", 10, color="soft", wraplength=wrap).pack(anchor="w", pady=(4, 0))
            return
        erased = self.store.is_erased(r)
        _, long, col, _ = self.client_status(r)
        head = tk.Frame(side, bg=bg); head.pack(fill="x")
        av = tk.Canvas(head, width=44, height=44, bg=bg, highlightthickness=0); av.pack(side="left", padx=(0, 12))
        av.create_oval(2, 2, 42, 42, fill=c["gold_soft"], outline=c["gold"], width=2)
        av.create_text(22, 22, text="–" if erased else (str(r.get("name") or "?").strip()[:1] or "?").upper(), fill=c["gold_text"], font=(FONT, 15, "bold"))
        who = tk.Frame(head, bg=bg); who.pack(side="left", fill="x", expand=True)
        self.label(who, r.get("name") or "(no name)", 13, True, wraplength=int(176 * self.k)).pack(anchor="w")
        self.label(who, core.PLAN_LABEL.get(r.get("plan"), r.get("plan") or ""), 9, color="soft", wraplength=int(176 * self.k)).pack(anchor="w")
        self.status_pill(side, long, col, "trash" if erased else {"good": "check", "red": "alert"}.get(col, "clock"), wrap=wrap - 30).pack(fill="x", pady=(12, 0))
        if erased:
            self.label(side, "The name, contact, note and code file were deleted. Your sales figures stay.", 10, color="soft", wraplength=wrap).pack(anchor="w", pady=(10, 0))
            return
        facts = ([f"SY {r['school_year']}"] if r.get("school_year") else []) + [f"Ends {r.get('expires') or '-'}", "Paid" if r.get("paid") == "Y" else "Not paid"]
        self.label(side, "  ·  ".join(facts), 9, color="soft", wraplength=wrap).pack(anchor="w", pady=(8, 0))
        ids = core.devices_of(r.get("device_ids"))
        self.label(side, ("Computer: " + "  ".join(ids)) if ids else "Computer: none (old code, not tied)", 9, color="soft", wraplength=wrap).pack(anchor="w")
        if (r.get("contact") or "").strip():
            self.label(side, "Contact: " + r["contact"].strip(), 9, color="soft", wraplength=wrap).pack(anchor="w")
        tk.Frame(side, bg=c["line"], height=1).pack(fill="x", pady=10)
        if r.get("moved_to"):
            self.label(side, f"This code was moved to {r['moved_to']}. Open that line to renew or send it again.", 10, color="soft", wraplength=wrap).pack(anchor="w")
        else:
            self.ibtn(side, "refresh", "Renew this client", self.renew, "primary").pack(fill="x")
            self.ibtn(side, "arrow", "Move to a new computer", self.move_selected, "secondary").pack(fill="x", pady=(6, 0))
            left = self.store.moves_left(r)
            self.label(side, f"Free moves left this term: {left}", 9, color="good" if left else "red", wraplength=wrap).pack(anchor="w", pady=(4, 0))
        self.ibtn(side, "lock", "Make revoked.json", self.make_revocation_file, "secondary").pack(fill="x", pady=(6, 0))
        self.label(side, "Copy for your chat", 9, True, "soft").pack(anchor="w", pady=(12, 4))
        row = tk.Frame(side, bg=bg); row.pack(fill="x")
        for i, (icon, text, cmd) in enumerate((("message", "Message", self.copy_old_message), ("key", "Code", self.copy_old), ("receipt", "Receipt", lambda: self.copy_receipt(self.selected())))):
            row.columnconfigure(i, weight=1, uniform="tile")
            self.tile_btn(row, icon, text, cmd).grid(row=0, column=i, sticky="nsew", padx=(0 if i == 0 else 3, 0 if i == 2 else 3))
        self.label(side, "They agreed to", 9, True, "soft").pack(anchor="w", pady=(12, 2))
        for text, on, cmd in (("Promo messages", r.get("promo_ok") == "Y", self.toggle_promo_ok), ("Use their testimonial", r.get("testimonial_ok") == "Y", self.toggle_testimonial_ok)):
            line = tk.Frame(side, bg=bg); line.pack(fill="x", pady=2)
            self.label(line, text, 10).pack(side="left")
            self.switch(line, on, cmd).pack(side="right")
        tk.Frame(side, bg=c["line"], height=1).pack(fill="x", pady=10)
        self.ibtn(side, "trash", "Erase this client", self.erase_selected, "danger").pack(fill="x")

    def selected(self):
        sel = self.tree.selection()
        if not sel:
            self.notice("Click a client in the list first.", "warn"); return None
        return self.rows[int(sel[0])]

    def renew(self):
        r = self.selected()
        if r and self.store.is_erased(r):
            self.notice("This client was erased. Make a new code from Step 2 if they come back.", "warn")
        elif r:
            self.renew_row(r)

    # comply C13: consent and erasure
    def toggle_promo_ok(self):
        r = self.selected()
        if not r:
            return
        if self.store.is_erased(r):
            self.notice("This client was erased.", "warn"); return
        on = r.get("promo_ok") != "Y"
        self.store.set_promo_ok(r["key_id"], on)
        self.show("clients")
        self.notice(("Promo messages: yes, from today. Keep their reply as proof." if on else "Promo messages: no. Do not send them promos.") + f"  ({r['name']})", "ok")

    def toggle_testimonial_ok(self):
        r = self.selected()
        if not r:
            return
        if self.store.is_erased(r):
            self.notice("This client was erased.", "warn"); return
        on = r.get("testimonial_ok") != "Y"
        self.store.set_testimonial_ok(r["key_id"], on)
        self.show("clients")
        self.notice(("Testimonial: yes. Keep their written permission." if on else "Testimonial: no. Do not quote them.") + f"  ({r['name']})", "ok")

    def erase_selected(self):
        r = self.selected()
        if not r:
            return
        if self.store.is_erased(r):
            self.notice("This client is already erased.", "warn"); return
        if not messagebox.askyesno("Erase this client", f"Erase {r['name']}?\n\nThe name, contact, note and the saved code file are deleted. Your sales figures (plan, dates, price, paid) stay.\n"
                                   "The code you already sent keeps working on their computer.\n\nThis cannot be undone."):
            return
        try:
            self.store.erase_client(r["key_id"])
        except (ValueError, OSError) as e:
            self.notice(str(e), "error"); return
        self.show("clients")
        self.notice("Erased. Also delete their messages, receipts and any copy you kept elsewhere (chat, phone, sheet).", "ok")

    def renew_row(self, r):
        start = self.store.renew_start(r)
        self.renew_of = r.get("key_id")
        self.v_name.set(r["name"]); self.v_contact.set(r.get("contact", "")); self.v_note.set("Renewal"); self.v_payref.set("")
        self.v_plan.set(r["plan"] if r["plan"] in core.SELL_PLANS else "yearly"); self.v_start.set(start.isoformat()); self.v_promocode.set(False)  # a promo is for the first purchase only
        for k in core.FEATURES:
            self.v_feat[k].set(k in core.features_of(r.get("features")))  # a renewal keeps the features they had
        if r.get("periods") and r["plan"] == "periods":
            top = str(core.tiers.PERIODS_PER_YEAR)  # a code made when the year had four terms may say 4: keep it inside the three
            self.v_from.set(min(r["periods"][0], top)); self.v_to.set(min(r["periods"][2], top))
        ids = core.devices_of(r.get("device_ids"))  # a renewal on the same computer keeps it; a move to a new computer is a transfer (S5)
        self.v_dev1.set(ids[0] if ids else "")
        self.plan_changed(); self.v_promo.set(r.get("promo_ok") == "Y")
        self.show("new")
        self.notice(f"Renewal filled in. It starts {start.isoformat()}, the later of today and their current end, so no days are lost. Check it, then press Make the code.", "ok")

    def copy_old(self):
        r = self.selected()
        if r:
            code = self.store.code_of(r)
            self.copy(code, "the code") if code else self.notice("The .lic file of this client was not found.", "error")

    def copy_old_message(self):
        r = self.selected()
        if r:
            code = self.store.code_of(r)
            self.copy(core.message_for(r["name"], r["plan"], r["expires"], code, r.get("school_year") or None, r.get("periods") or None, core.features_of(r.get("features"))), "the message") if code else self.notice("The .lic file of this client was not found.", "error")

    # devlock S7: the signed list of moved codes
    def make_revocation_file(self):
        try:
            path, n = self.store.make_revocation()
        except (ValueError, OSError) as e:
            self.notice(str(e), "error"); return
        self.clipboard_clear(); self.clipboard_append(str(path)); self.update()
        self.notice(f"Saved {path.name} with {n} moved code(s). Upload it to the GitHub repo (the path is copied).", "ok")

    # devlock S5: move a license to another computer
    def move_selected(self):
        r = self.selected()
        if not r:
            return
        if self.store.is_erased(r):
            self.notice("This client was erased.", "warn"); return
        self.move_dialog(r)

    def move_dialog(self, r):
        c = self.c
        win = tk.Toplevel(self); win.title("Move to a new computer"); win.configure(bg=c["surface"], padx=24, pady=20)
        try:
            win.transient(self); win.resizable(False, False)
        except tk.TclError:
            pass
        head = tk.Frame(win, bg=c["surface"]); head.pack(fill="x", pady=(0, 10))
        ic = tk.Canvas(head, width=18, height=18, bg=c["surface"], highlightthickness=0); ic.pack(side="left", padx=(0, 8)); draw_icon(ic, "arrow", c["gold_text"])
        self.label(head, f"Move {r.get('name')} to a new computer", 13, True).pack(side="left")
        left = self.store.moves_left(r)
        olds = core.devices_of(r.get("device_ids"))
        self.label(win, f"Same name, plan, features and end date ({r.get('expires')}). No payment and no receipt.\nFree moves left this term: {left}.", 10, color="good" if left else "red", wraplength=460).pack(anchor="w")
        self.label(win, "The old computer: " + (olds[0] if olds else "none (old code)") + ". Its code keeps working there; Katuwang cannot switch it off yet.", 10, color="soft", wraplength=460).pack(anchor="w", pady=(2, 10))
        v_new, v_rel = tk.StringVar(), {"text": None}
        self.field(win, "Machine ID of the NEW computer", v_new, "Copy it from the client's request: KTM-XXXXX-XXXXX-XXXXX-XXXXX.")
        info = self.label(win, "Release file from the old computer: none (optional)", 10, color="soft", wraplength=460)
        def load():
            path = filedialog.askopenfilename(title="Release file", filetypes=[("Katuwang release", "*.json *.katuwang-release"), ("All files", "*.*")], parent=win)
            if not path:
                return
            try:
                text = open(path, encoding="utf-8-sig").read()
                core.Store.read_release(text)
            except (OSError, ValueError) as e:
                messagebox.showwarning("Release file", str(e), parent=win); return
            v_rel["text"] = text
            info.configure(text="Release file: " + os.path.basename(path) + " (it is checked when you press Make the code)")
        row = tk.Frame(win, bg=c["surface"]); row.pack(fill="x", pady=(8, 0))
        self.ibtn(row, "upload", "Load release file (optional)", load, "secondary").pack(side="left")
        info.pack(anchor="w", pady=(6, 0))
        def ok():
            try:
                code, fname, new_row = self.store.transfer(r["key_id"], v_new.get(), release=v_rel["text"])
            except (ValueError, OSError, core.lc.LicenseError) as e:
                messagebox.showwarning("Cannot move", getattr(e, "message", None) or str(e), parent=win); return
            win.destroy()
            end = new_row["expires"]
            self.last, self.sent, self.last_moved = (new_row["name"], new_row["plan"], end, code, fname), False, True
            self.last_terms = (new_row.get("school_year") or None, new_row.get("periods") or None, core.features_of(new_row.get("features")))
            self.show("send")
            self.notice(f"The code for the new computer is made ({fname}). The old line is marked Moved. Send it, and remind them to use Backup and Restore for their records.", "ok")
        bar = tk.Frame(win, bg=c["surface"]); bar.pack(fill="x", pady=(14, 0))
        self.ibtn(bar, "check", "Make the code", ok, "primary").pack(side="right")
        self.ibtn(bar, "arrow", "Cancel", win.destroy, "ghost").pack(side="right", padx=(0, 8))

    def open_folder(self):
        self.store.private.mkdir(parents=True, exist_ok=True)
        try:
            os.startfile(self.store.root)
        except AttributeError:
            self.notice(f"Folder: {self.store.root}", "warn")

    def page_check(self, p):
        c = self.c
        cols = self.two(p, (1, 1)); cols.pack(fill="both", expand=True)
        card = self.card(cols, "Paste a license code", icon="key"); self.put(card, 0)
        self.chk_in = self.textbox(card, 6); self.chk_in.pack(fill="both", expand=True)
        self.ibtn(card, "search", "Check", self.do_check, "primary").pack(anchor="w", pady=(12, 0))
        self.chk_card = self.card(cols, "Result", dashed=True, icon="search"); self.put(self.chk_card, 1, True)
        self.label(self.chk_card, "Paste a code on the left and press Check.", 11, color="soft").pack(anchor="w")

    @staticmethod
    def opens_text(info):
        feat = info.get("feat")
        if feat is None or list(feat) == list(core.FEATURES):
            return "Opens: everything"
        return "Opens: " + (", ".join(core.FEATURE_LABEL[k] for k in feat) or "nothing")

    def do_check(self):
        c = self.c
        for w in self.chk_card.winfo_children()[1:]: w.destroy()
        try:
            info, st, left = self.store.check(self.chk_in.get("1.0", "end"))
        except core.lc.LicenseError as e:
            self.status_pill(self.chk_card, "Not valid", "red", "alert").pack(anchor="w")
            w = self.label(self.chk_card, e.message, 11, color="soft", wraplength=300); w.pack(anchor="w", pady=(6, 0)); self.autowrap(w, self.chk_card); return
        except (ValueError, OSError) as e:
            self.status_pill(self.chk_card, str(e), "red", "alert", wrap=300).pack(anchor="w"); return
        word, col, icon = {"active": (f"Working, {left} days left", "good", "check"), "grace": ("Ended, still inside the 7 days of grace", "gold_text", "clock"),
                           "expired": ("Ended. The app goes back to the Free plan", "red", "alert")}[st]
        self.status_pill(self.chk_card, "Valid, made by your key", "good", "check").pack(anchor="w", pady=(0, 8))
        for t in (info["name"], core.PLAN_LABEL[info["plan"]], *(["SY " + info["sy"]] if info.get("sy") else []), *(["Promo"] if info.get("promo") else []), self.opens_text(info),
                  ("Computer: " + "  ".join(info["dev"])) if info.get("dev") else "Computer: none (old code, not tied)",
                  f"{info['issued']} to {info['expires']}", "No. " + info["id"]):
            self.chip(self.chk_card, t, "ink").pack(anchor="w", pady=2)
        self.status_pill(self.chk_card, word, col, icon, wrap=300).pack(anchor="w", pady=(8, 0))

    # ---------- key actions ----------
    def make_key(self):
        try:
            self.store.make_key()
        except (ValueError, OSError) as e:
            self.notice(str(e), "error"); return
        self.show("key"); self.notice("Your key is made. Now back up the private key.", "ok")

    def backup(self):
        folder = filedialog.askdirectory(title="Choose a folder or flash drive for the backup")
        if folder:
            self.notice(f"Backup saved: {self.store.backup_key(folder)}. Keep it away from the clients' files.", "ok")

    def import_key(self):
        c = self.c
        win = tk.Toplevel(self); win.title("Use my existing key"); win.configure(bg=c["surface"], padx=24, pady=20)
        try:
            win.transient(self); win.resizable(False, False)
        except tk.TclError:
            pass
        head = tk.Frame(win, bg=c["surface"]); head.pack(fill="x", pady=(0, 10))
        ic = tk.Canvas(head, width=18, height=18, bg=c["surface"], highlightthickness=0); ic.pack(side="left", padx=(0, 8)); draw_icon(ic, "key", c["gold_text"])
        self.label(head, "Use my existing key", 13, True).pack(side="left")
        self.label(win, "Paste the 64-character private key, or load private.key:", 11, color="soft").pack(anchor="w", pady=(0, 8))
        box = self.textbox(win, 3); box.configure(width=60); box.pack()
        def load():
            path = filedialog.askopenfilename(title="private.key", parent=win)
            if path:
                box.delete("1.0", "end"); box.insert("1.0", open(path, encoding="ascii", errors="ignore").read())
        def ok():
            try:
                self.store.import_key(box.get("1.0", "end"))
            except (ValueError, OSError) as e:
                messagebox.showwarning("Key not accepted", str(e), parent=win); return
            win.destroy(); self.show("key"); self.notice("Key loaded.", "ok")
        bar = tk.Frame(win, bg=c["surface"]); bar.pack(fill="x", pady=(14, 0))
        self.ibtn(bar, "upload", "Load file", load, "secondary").pack(side="left"); self.ibtn(bar, "check", "Use this key", ok, "primary").pack(side="right")


if __name__ == "__main__":
    App().mainloop()
