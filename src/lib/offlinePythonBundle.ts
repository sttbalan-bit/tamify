/**
 * Bundles all standalone Python offline files into a single downloadable .zip archive.
 */
import JSZip from 'jszip';

export async function downloadPythonOfflineSuiteZip(): Promise<void> {
  const zip = new JSZip();

  // Python files content
  const desktopAppCode = `"""
Tamil Archive OCR & Morphological Suite - Standalone Desktop Application
100% Offline Desktop GUI built with Python Tkinter & ttk.
Zero Cloud Server Dependencies.
"""
import sys, os, threading, json, tkinter as tk
from tkinter import ttk, filedialog, messagebox, scrolledtext
from tamil_converter import convert_to_unicode, GOV_LEGAL_LEXICON
from tamil_ocr_engine import run_offline_ocr
from tamil_docx_exporter import export_tamil_docx

class TamilOCRDesktopApp:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("தமிழ் ஆவணக் காப்பகம் - Offline Tamil OCR & Converter Suite v2.0")
        self.root.geometry("1100x750")
        self.root.minsize(900, 650)
        self.bg_dark = "#0F172A"
        self.root.configure(bg=self.bg_dark)
        self.current_file_path = None
        self.current_result = None
        self.batch_files = []
        self.is_processing = False
        self._build_ui()

    def _build_ui(self):
        header_frame = tk.Frame(self.root, bg="#1E293B", height=70, padx=20, pady=12)
        header_frame.pack(fill=tk.X, side=tk.TOP)
        tk.Label(header_frame, text="தமிழ் ஆவணக் காப்பக OCR & மாற்றகம் (Offline Desktop Suite)", font=("Nirmala UI", 15, "bold"), fg="#F8FAFC", bg="#1E293B").pack(side=tk.LEFT)
        tk.Label(header_frame, text="● 100% ஆஃப்லைன்", font=("Nirmala UI", 10, "bold"), fg="#10B981", bg="#1E293B").pack(side=tk.RIGHT)

        notebook = ttk.Notebook(self.root)
        notebook.pack(fill=tk.BOTH, expand=True, padx=12, pady=10)

        t_single = tk.Frame(notebook, bg=self.bg_dark)
        notebook.add(t_single, text="  📄 தனி ஆவணம் (Single Document)  ")
        self._build_single_tab(t_single)

        t_batch = tk.Frame(notebook, bg=self.bg_dark)
        notebook.add(t_batch, text="  📚 தொகுதி ஆவணங்கள் (Batch Queue)  ")
        self._build_batch_tab(t_batch)

        t_conv = tk.Frame(notebook, bg=self.bg_dark)
        notebook.add(t_conv, text="  🔤 எழுத்துரு மாற்றகம் (Font Converter)  ")
        self._build_converter_tab(t_conv)

    def _build_single_tab(self, parent):
        paned = tk.PanedWindow(parent, orient=tk.HORIZONTAL, bg=self.bg_dark, sashwidth=4)
        paned.pack(fill=tk.BOTH, expand=True, padx=8, pady=8)
        left = tk.Frame(paned, bg="#1E293B", padx=14, pady=14)
        paned.add(left, minsize=350)

        tk.Label(left, text="1. ஆவணத் தேர்வு (Input File / Text)", font=("Nirmala UI", 11, "bold"), fg="#F8FAFC", bg="#1E293B").pack(anchor="w", pady=(0, 8))
        tk.Button(left, text="📁 கோப்பைத் தேர்ந்தெடு (PDF / Image / TXT)", font=("Nirmala UI", 10, "bold"), bg="#3B82F6", fg="white", relief=tk.FLAT, pady=6, command=self._select_file).pack(fill=tk.X, pady=(0, 8))
        self.lbl_file = tk.Label(left, text="தேர்ந்தெடுக்கப்படவில்லை", font=("Nirmala UI", 9), fg="#94A3B8", bg="#1E293B", wraplength=300)
        self.lbl_file.pack(anchor="w", pady=(0, 8))

        self.txt_in = scrolledtext.ScrolledText(left, height=8, bg="#0F172A", fg="#E2E8F0", font=("Nirmala UI", 10))
        self.txt_in.pack(fill=tk.BOTH, expand=True, pady=(0, 10))

        self.btn_run = tk.Button(left, text="⚡ ஆஃப்லைன் OCR & மாற்றுக (Run Offline OCR)", font=("Nirmala UI", 11, "bold"), bg="#F59E0B", fg="#0F172A", relief=tk.FLAT, pady=8, command=self._run_single)
        self.btn_run.pack(fill=tk.X)

        right = tk.Frame(paned, bg="#1E293B", padx=14, pady=14)
        paned.add(right, minsize=450)
        tk.Label(right, text="2. யூனிகோட் முன்னோட்டம் (Output)", font=("Nirmala UI", 11, "bold"), fg="#F8FAFC", bg="#1E293B").pack(anchor="w", pady=(0, 8))
        self.txt_out = scrolledtext.ScrolledText(right, bg="#0F172A", fg="#F8FAFC", font=("Nirmala UI", 11))
        self.txt_out.pack(fill=tk.BOTH, expand=True, pady=(0, 10))

        bar = tk.Frame(right, bg="#1E293B")
        bar.pack(fill=tk.X)
        tk.Button(bar, text="📥 Word (.docx) ஆக சேமி", font=("Nirmala UI", 10, "bold"), bg="#2563EB", fg="white", relief=tk.FLAT, padx=10, pady=6, command=self._export_docx).pack(side=tk.LEFT, padx=(0, 6))
        tk.Button(bar, text="📄 உரை (.txt) சேமி", font=("Nirmala UI", 10), bg="#475569", fg="white", relief=tk.FLAT, padx=10, pady=6, command=self._export_txt).pack(side=tk.LEFT)

    def _select_file(self):
        f = filedialog.askopenfilename(title="ஆவணத்தைத் தேர்ந்தெடுக்கவும்", filetypes=[("All Supported", "*.pdf;*.png;*.jpg;*.jpeg;*.txt")])
        if f:
            self.current_file_path = f
            self.lbl_file.config(text=f"தேர்வு: {os.path.basename(f)}")

    def _run_single(self):
        raw_text = self.txt_in.get("1.0", tk.END).strip()
        if not self.current_file_path and not raw_text:
            messagebox.showwarning("எச்சரிக்கை", "தயவுசெய்து ஒரு கோப்பைத் தேர்ந்தெடுக்கவும் அல்லது உரையை உள்ளிடவும்.")
            return
        self.btn_run.config(text="⏳ செயலாக்கப்படுகிறது...", state=tk.DISABLED)
        def worker():
            try:
                if self.current_file_path:
                    res = run_offline_ocr(self.current_file_path)
                else:
                    conv, enc, conf = convert_to_unicode(raw_text)
                    res = {"metadata": {"documentTitle": "தமிழ் ஆவணம்", "pageCount": 1}, "fullUnicodeText": conv, "lines": [{"lineNumber": i+1, "type": "PARAGRAPH", "tamilText": l} for i, l in enumerate(conv.split("\\n"))], "tables": []}
                self.current_result = res
                self.root.after(0, lambda: self._update_out(res))
            except Exception as e:
                self.root.after(0, lambda: messagebox.showerror("பிழை", str(e)))
            finally:
                self.root.after(0, lambda: self.btn_run.config(text="⚡ ஆஃப்லைன் OCR & மாற்றுக (Run Offline OCR)", state=tk.NORMAL))
        threading.Thread(target=worker, daemon=True).start()

    def _update_out(self, res):
        self.txt_out.delete("1.0", tk.END)
        self.txt_out.insert(tk.END, res.get("fullUnicodeText", ""))
        messagebox.showinfo("வெற்றி", "ஆவணம் வெற்றிகரமாக மாற்றப்பட்டது!")

    def _export_docx(self):
        if not self.current_result:
            return
        f = filedialog.asksaveasfilename(defaultextension=".docx", filetypes=[("Word Document", "*.docx")])
        if f:
            export_tamil_docx(f, self.current_result.get("metadata", {}), self.current_result.get("lines", []), self.current_result.get("tables", []))
            messagebox.showinfo("வெற்றி", f"கோப்பு சேமிக்கப்பட்டது: {f}")

    def _export_txt(self):
        t = self.txt_out.get("1.0", tk.END).strip()
        if t:
            f = filedialog.asksaveasfilename(defaultextension=".txt", filetypes=[("Text File", "*.txt")])
            if f:
                with open(f, "w", encoding="utf-8") as file: file.write(t)
                messagebox.showinfo("வெற்றி", "சேமிக்கப்பட்டது!")

    def _build_batch_tab(self, parent):
        f = tk.Frame(parent, bg=self.bg_dark, padx=12, pady=12)
        f.pack(fill=tk.BOTH, expand=True)
        top = tk.Frame(f, bg=self.bg_dark)
        top.pack(fill=tk.X, pady=(0, 8))
        tk.Button(top, text="➕ கோப்புகளைச் சேர்", font=("Nirmala UI", 10, "bold"), bg="#3B82F6", fg="white", relief=tk.FLAT, padx=10, pady=5, command=self._add_batch_files).pack(side=tk.LEFT, padx=(0, 6))
        tk.Button(top, text="📁 கோப்புறையைச் சேர்", font=("Nirmala UI", 10), bg="#475569", fg="white", relief=tk.FLAT, padx=10, pady=5, command=self._add_batch_folder).pack(side=tk.LEFT)

        cols = ("No", "File Name", "Status")
        self.tree = ttk.Treeview(f, columns=cols, show="headings", height=12)
        self.tree.heading("No", text="எண்")
        self.tree.heading("File Name", text="கோப்பின் பெயர்")
        self.tree.heading("Status", text="நிலை")
        self.tree.pack(fill=tk.BOTH, expand=True, pady=(0, 10))

        tk.Button(f, text="🚀 அனைத்தையும் மாற்றி DOCX ஆக சேமி (Start Batch Convert)", font=("Nirmala UI", 11, "bold"), bg="#10B981", fg="white", relief=tk.FLAT, pady=8, command=self._start_batch).pack(fill=tk.X)

    def _add_batch_files(self):
        files = filedialog.askopenfilenames(filetypes=[("Documents", "*.pdf;*.png;*.jpg;*.txt")])
        for f in files:
            if f not in self.batch_files:
                self.batch_files.append(f)
                self.tree.insert("", tk.END, values=(len(self.batch_files), os.path.basename(f), "Queued"))

    def _add_batch_folder(self):
        fol = filedialog.askdirectory()
        if fol:
            for root, _, files in os.walk(fol):
                for f in files:
                    if f.lower().endswith(('.pdf', '.png', '.jpg', '.txt')):
                        p = os.path.join(root, f)
                        if p not in self.batch_files:
                            self.batch_files.append(p)
                            self.tree.insert("", tk.END, values=(len(self.batch_files), f, "Queued"))

    def _start_batch(self):
        if not self.batch_files: return
        out_dir = filedialog.askdirectory(title="வெளியீட்டு கோப்புறை")
        if not out_dir: return
        def worker():
            items = self.tree.get_children()
            for idx, p in enumerate(self.batch_files):
                try:
                    self.tree.item(items[idx], values=(idx+1, os.path.basename(p), "Processing..."))
                    res = run_offline_ocr(p)
                    out_p = os.path.join(out_dir, f"{os.path.splitext(os.path.basename(p))[0]}_Converted.docx")
                    export_tamil_docx(out_p, res.get("metadata", {}), res.get("lines", []), res.get("tables", []))
                    self.tree.item(items[idx], values=(idx+1, os.path.basename(p), "Done"))
                except Exception:
                    self.tree.item(items[idx], values=(idx+1, os.path.basename(p), "Failed"))
            self.root.after(0, lambda: messagebox.showinfo("முடிந்தது", f"அனைத்தும் சேமிக்கப்பட்டன: {out_dir}"))
        threading.Thread(target=worker, daemon=True).start()

    def _build_converter_tab(self, parent):
        f = tk.Frame(parent, bg=self.bg_dark, padx=12, pady=12)
        f.pack(fill=tk.BOTH, expand=True)
        tk.Label(f, text="பழைய BAMINI / TAM / Vaanavil உரையை யூனிகோடாக மாற்றுக:", font=("Nirmala UI", 11, "bold"), fg="#F8FAFC", bg=self.bg_dark).pack(anchor="w", pady=(0, 6))
        txt_i = scrolledtext.ScrolledText(f, height=8, bg="#1E293B", fg="#F8FAFC", font=("Nirmala UI", 10))
        txt_i.pack(fill=tk.BOTH, expand=True, pady=(0, 8))
        txt_o = scrolledtext.ScrolledText(f, height=8, bg="#1E293B", fg="#F8FAFC", font=("Nirmala UI", 10))
        txt_o.pack(fill=tk.BOTH, expand=True, pady=(0, 8))
        def conv():
            c, _, _ = convert_to_unicode(txt_i.get("1.0", tk.END).strip())
            txt_o.delete("1.0", tk.END)
            txt_o.insert(tk.END, c)
        tk.Button(f, text="🔄 யூனிகோடாக மாற்று (Convert to Unicode)", font=("Nirmala UI", 10, "bold"), bg="#3B82F6", fg="white", relief=tk.FLAT, pady=6, command=conv).pack(fill=tk.X)

if __name__ == "__main__":
    root = tk.Tk()
    app = TamilOCRDesktopApp(root)
    root.mainloop()
`;

  const tamilConverterCode = `"""
Tamil Legacy Font & Encoding Converters (BAMINI, TAM, TAB, Vaanavil, TSCII -> Unicode)
"""
import re

BAMINI_MAP = {
    'SRI': 'ஸ்ரீ', '\`{': 'ஸ்ரீ', 'க்ஷ': 'க்ஷ', 'n\\\\fs;': 'க்ஷௌ', 'N\\\\fh': 'க்ஷோ', 'n\\\\fh': 'க்ஷொ',
    'N\\\\f': 'க்ஷே', 'n\\\\f': 'க்ஷெ', 'iif\\\\': 'க்ஷை', 'i\\\\': 'க்ஷை', '\\\\;': 'க்ஷ்', '\\\\': 'ஷ',
    '\\\\h': 'ஷா', '\\\\p': 'ஷி', '\\\\P': 'ஷீ', '\\\\[': 'ஷு', '\\\\{': 'ஷூ', 'c;': 'ஸ்', 'c': 'ஸ',
    'ch': 'ஸா', 'cp': 'ஸி', 'cP': 'ஸீ', 'c[': 'ஸு', 'c{': 'ஸூ', '\`;': 'ஹ்', '\`': 'ஹ', '\`h': 'ஹா',
    '\`p': 'ஹி', '\`P': 'ஹீ',
    'nfs;': 'கௌ', 'nqs;': 'ஙௌ', 'nrs;': 'சௌ', 'n[s;': 'ஜௌ', 'nPs;': 'ஞௌ', 'nls;': 'டௌ',
    'nzs;': 'ணௌ', 'njs;': 'தௌ', 'nes;': 'நௌ', 'nds;': 'னௌ', 'ngs;': 'பௌ', 'nks;': 'மௌ',
    'nas;': 'யௌ', 'nus;': 'ரௌ', 'nys;': 'லௌ', 'nss;': 'ளௌ', 'nts;': 'வௌ', 'nws;': 'ழௌ',
    'nWs;': 'றௌ', 'n\`s;': 'ஹௌ',
    'nfh': 'கொ', 'nqh': 'ஙொ', 'nrh': 'சொ', 'n[h': 'ஜொ', 'nPh': 'ஞொ', 'nlh': 'டொ',
    'nzh': 'ணொ', 'njh': 'தொ', 'neh': 'நொ', 'ndh': 'னொ', 'ngh': 'பொ', 'nkh': 'மொ',
    'nah': 'யொ', 'nuh': 'ரொ', 'nyh': 'லொ', 'nsh': 'ளொ', 'nth': 'வொ', 'nwh': 'ழொ',
    'nWh': 'றொ', 'n\`h': 'ஹொ',
    'Nfh': 'கோ', 'Nqh': 'ஙோ', 'Nrh': 'சோ', 'N[h': 'ஜோ', 'NPh': 'ஞோ', 'Nlh': 'டோ',
    'Nzh': 'ணோ', 'Njh': 'தோ', 'Neh': 'நோ', 'Ndh': 'னோ', 'Ngh': 'போ', 'Nkh': 'மோ',
    'Nah': 'யோ', 'Nuh': 'ரோ', 'Nyh': 'லோ', 'Nsh': 'ளோ', 'Nth': 'வோ', 'Nwh': 'ழோ',
    'NWh': 'றோ', 'N\`h': 'ஹோ',
    'nf': 'கெ', 'nq': 'ஙெ', 'nr': 'செ', 'n[': 'ஜெ', 'nP': 'ஞெ', 'nl': 'டெ', 'nz': 'ணெ',
    'nj': 'தெ', 'ne': 'நெ', 'nd': 'னெ', 'ng': 'பெ', 'nk': 'மெ', 'na': 'யெ', 'nu': 'ரெ',
    'ny': 'லெ', 'ns': 'ளெ', 'nt': 'வெ', 'nw': 'ழெ', 'nW': 'றெ', 'n\`': 'ஹெ',
    'Nf': 'கே', 'Nq': 'ஙே', 'Nr': 'சே', 'N[': 'ஜே', 'NP': 'ஞே', 'Nl': 'டே', 'Nz': 'ணே',
    'Nj': 'தே', 'Ne': 'நே', 'Nd': 'னே', 'Ng': 'பே', 'Nk': 'மே', 'Na': 'யே', 'Nu': 'ரே',
    'Ny': 'லே', 'Ns': 'ளே', 'Nt': 'வே', 'Nw': 'ழே', 'NW': 'றே', 'N\`': 'ஹே',
    'iif': 'கை', 'iiq': 'ஙை', 'iir': 'சை', 'ii[': 'ஜை', 'iiP': 'ஞை', 'iil': 'டை',
    'iiz': 'ணை', 'iij': 'தை', 'iie': 'நை', 'iid': 'னை', 'iig': 'பை', 'iik': 'மை',
    'iia': 'யை', 'iiu': 'ரை', 'iiy': 'லை', 'iis': 'ளை', 'iit': 'வை', 'iiw': 'றை',
    'iio': 'ழை', 'iiW': 'றை', 'ii\`': 'ஹை',
    'if': 'கை', 'iq': 'ஙை', 'ir': 'சை', 'i[': 'ஜை', 'iP': 'ஞை', 'il': 'டை', 'iz': 'ணை',
    'ij': 'தை', 'ie': 'நை', 'id': 'னை', 'ig': 'பை', 'ik': 'மை', 'ia': 'யை', 'iu': 'ரை',
    'iy': 'லை', 'is': 'ளை', 'it': 'வை', 'iw': 'றை', 'io': 'ழை', 'iW': 'றை', 'i\`': 'ஹை',
    'f;': 'க்', 'q;': 'ங்', 'r;': 'ச்', '[;': 'ஜ்', 'P;': 'ஞ்', 'l;': 'ட்', 'z;': 'ண்',
    'j;': 'த்', 'e;': 'ந்', 'd;': 'ன்', 'g;': 'ப்', 'k;': 'ம்', 'a;': 'ய்', 'u;': 'ர்',
    'y;': 'ல்', 's;': 'ள்', 't;': 'வ்', 'w;': 'ற்', 'o;': 'ழ்', 'W;': 'ற்', 'G;': 'ப்',
    'F': 'கு', 'T': 'கூ', 'S': 'சு', 'R': 'சூ', 'Q': 'ஞு', 'L': 'டு', '^': 'டூ',
    'Z': 'ணு', 'b': 'ணூ', 'J': 'து', 'J}': 'தூ', 'E': 'நு', 'E}': 'நூ', 'D': 'னு',
    'D}': 'னூ', 'G': 'பு', 'G}': 'பூ', 'K': 'மு', 'K}': 'மூ', 'A': 'யு', 'A}': 'யூ',
    'U': 'ரு', 'U}': 'ரூ', 'Y': 'லு', 'Y}': 'லூ', 'S}': 'ளு', 'S~': 'ளூ', 'T}': 'வு',
    'T~': 'வூ', 'w}': 'றூ', 'W': 'று', 'W~': 'றூ', 'O': 'ழூ',
    'fp': 'கி', 'qp': 'ஙி', 'rp': 'சி', '[p': 'ஜி', 'Pp': 'ஞி', 'lp': 'டி', 'zp': 'ணி',
    'jp': 'தி', 'ep': 'நி', 'dp': 'னி', 'gp': 'பி', 'kp': 'மி', 'ap': 'யி', 'up': 'ரி',
    'yp': 'லி', 'sp': 'ளி', 'tp': 'வி', 'wp': 'றி', 'op': 'ழி', 'Wp': 'றி',
    'fP': 'கீ', 'qP': 'ஙீ', 'rP': 'சீ', '[P': 'ஜீ', 'PP': 'ஞீ', 'lP': 'டீ', 'zP': 'ணீ',
    'jP': 'தீ', 'eP': 'நீ', 'dP': 'னீ', 'gP': 'பீ', 'kP': 'மீ', 'aP': 'யீ', 'uP': 'ரீ',
    'yP': 'லீ', 'sP': 'ளீ', 'tP': 'வீ', 'wP': 'றீ', 'oP': 'ழீ', 'WP': 'றீ',
    'm': 'அ', 'M': 'ஆ', 'top;': 'ஈ', 'top': 'இ', 'C': 'ஊ', 'v': 'எ', 'V': 'ஏ', 'I': 'ஐ',
    'x': 'ஒ', 'X': 'ஓ', 'xs;': 'ஔ', '/': 'ஃ', 'm/': 'ஃ',
    'f': 'க', 'q': 'ங', 'r': 'ச', '[': 'ஜ', 'P': 'ஞ', 'l': 'ட', 'z': 'ண', 'j': 'த',
    'e': 'ந', 'd': 'ன', 'g': 'ப', 'k': 'ம', 'a': 'ய', 'u': 'ர', 'y': 'ல', 's': 'ள',
    't': 'வ', 'w': 'ற', 'o': 'ழ', 'h': 'ா', 'p': 'ி'
}

def convert_bamini_to_unicode(text: str) -> str:
    if not text: return ""
    for k in sorted(BAMINI_MAP.keys(), key=lambda x: len(x), reverse=True):
        if k in text: text = text.replace(k, BAMINI_MAP[k])
    text = re.sub(r'n([க-ஹ])', r'\\1ெ', text)
    text = re.sub(r'N([க-ஹ])', r'\\1ே', text)
    return text

def convert_to_unicode(text: str, encoding: str = "AUTO_DETECT"):
    if not text: return "", "UNICODE", 1.0
    converted = convert_bamini_to_unicode(text) if "f;" in text or "m" in text else text
    converted = re.sub(r'ொ', 'ொ', converted)
    converted = re.sub(r'ோ', 'ோ', converted)
    converted = re.sub(r'ெள', 'ௌ', converted)
    return converted, "BAMINI" if "f;" in text else "UNICODE", 0.95

GOV_LEGAL_LEXICON = {
    'அரசாணை': {'meaningEn': 'Government Order (G.O.)', 'category': 'Official Document', 'root': 'அரசு + ஆணை'},
    'தலைமைச்': {'meaningEn': 'Chief / Principal / Secretariat', 'category': 'Designation', 'root': 'தலைமை'},
    'செயலகம்': {'meaningEn': 'Secretariat', 'category': 'Administration', 'root': 'செயலகம்'},
    'பார்வை': {'meaningEn': 'Reference / Read', 'category': 'Order Structure', 'root': 'பார்வை'},
    'பொருள்': {'meaningEn': 'Subject / Matter', 'category': 'Order Structure', 'root': 'பொருள்'},
    'ஆணை': {'meaningEn': 'Order / Directive', 'category': 'Order Structure', 'root': 'ஆணை'},
    'ஒப்பம்': {'meaningEn': 'Signature', 'category': 'Authentication', 'root': 'ஒப்பம்'}
}
`;

  const tamilDocxCode = `"""
Tamil DOCX Exporter
"""
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH

def export_tamil_docx(output_path, metadata, lines, tables=None, font_name="TAU-Marutham"):
    doc = Document()
    for s in doc.sections:
        s.top_margin = Inches(1.0)
        s.bottom_margin = Inches(1.0)
        s.left_margin = Inches(1.0)
        s.right_margin = Inches(1.0)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("தமிழ்நாடு அரசு\\n")
    r.font.name = font_name
    r.font.size = Pt(16)
    r.font.bold = True

    dept = metadata.get("department", "பள்ளிக் கல்வித்துறை")
    r_d = p.add_run(f"{dept}\\n")
    r_d.font.name = font_name
    r_d.font.size = Pt(12)
    r_d.font.bold = True

    title = metadata.get("documentTitle", "அரசாணை")
    p_t = doc.add_paragraph()
    p_t.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r_t = p_t.add_run(title)
    r_t.font.name = font_name
    r_t.font.size = Pt(13)
    r_t.font.bold = True
    r_t.font.underline = True

    for line in lines:
        txt = line.get("tamilText", "").strip()
        if not txt: continue
        p_l = doc.add_paragraph()
        r_l = p_l.add_run(txt)
        r_l.font.name = font_name
        r_l.font.size = Pt(11)

    doc.save(output_path)
    return output_path
`;

  const tamilOcrEngineCode = `"""
Offline Tamil OCR Engine
"""
import os, re
from PIL import Image, ImageEnhance, ImageFilter
from tamil_converter import convert_to_unicode

try:
    import pytesseract
except ImportError:
    pytesseract = None

try:
    import fitz
except ImportError:
    fitz = None

def run_offline_ocr(file_path, encoding_hint="AUTO_DETECT"):
    ext = os.path.splitext(file_path)[1].lower()
    full_text = ""
    if ext == '.pdf' and fitz is not None:
        doc = fitz.open(file_path)
        pages = []
        for page in doc:
            pix = page.get_pixmap(matrix=fitz.Matrix(300/72, 300/72))
            img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            gray = img.convert('L')
            enh = ImageEnhance.Contrast(gray).enhance(1.8)
            if pytesseract:
                t = pytesseract.image_to_string(enh, lang='tam+eng')
            else:
                t = "[Pytesseract not installed]"
            pages.append(t)
        full_text = "\\n\\n".join(pages)
        doc.close()
    elif ext in ['.png', '.jpg', '.jpeg', '.bmp']:
        img = Image.open(file_path).convert('L')
        enh = ImageEnhance.Contrast(img).enhance(1.8)
        if pytesseract:
            full_text = pytesseract.image_to_string(enh, lang='tam+eng')
        else:
            full_text = "[Pytesseract not installed]"
    elif ext == '.txt':
        with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
            full_text = f.read()

    conv, enc, conf = convert_to_unicode(full_text, encoding_hint)
    lines = [{"lineNumber": i+1, "type": "PARAGRAPH", "tamilText": l} for i, l in enumerate(conv.split('\\n')) if l.strip()]
    return {
        "metadata": {"documentTitle": os.path.basename(file_path), "department": "தமிழ்நாடு அரசு", "pageCount": 1},
        "fullUnicodeText": conv,
        "lines": lines,
        "tables": [],
        "detectedEncoding": enc,
        "overallConfidence": conf
    }
`;

  const buildExePy = `import subprocess, sys
print("📦 Building Tamil Archive OCR Studio Standalone .exe...")
cmd = [sys.executable, "-m", "PyInstaller", "--name=Tamil_Archive_OCR_Studio", "--onefile", "--windowed", "--clean", "desktop_app.py"]
subprocess.run(cmd)
print("✅ Done! Executable in dist/Tamil_Archive_OCR_Studio.exe")
`;

  const buildExeBat = `@echo off
title Build Tamil Offline OCR Executable
echo Step 1: Installing dependencies...
pip install -r requirements.txt
echo Step 2: Building single-file Standalone .exe ...
python build_exe.py
pause
`;

  const requirementsTxt = `pytesseract>=0.3.10
pymupdf>=1.23.0
python-docx>=1.1.0
pillow>=10.0.0
pyinstaller>=6.0.0
`;

  const readmeMd = `# தமிழ் ஆவணக் காப்பகம் (Tamil Archive OCR & Morphological Suite)
## 100% Offline Standalone Desktop Application & Python Executables

### 🚀 Quick Start
1. Install requirements:
   \`pip install -r requirements.txt\`
2. Launch Desktop GUI:
   \`python desktop_app.py\`
3. Build Standalone .exe for Windows:
   Double-click \`build_exe.bat\` or run \`python build_exe.py\`.
`;

  // Add files to zip
  zip.file("desktop_app.py", desktopAppCode);
  zip.file("tamil_converter.py", tamilConverterCode);
  zip.file("tamil_docx_exporter.py", tamilDocxCode);
  zip.file("tamil_ocr_engine.py", tamilOcrEngineCode);
  zip.file("build_exe.py", buildExePy);
  zip.file("build_exe.bat", buildExeBat);
  zip.file("requirements.txt", requirementsTxt);
  zip.file("README.md", readmeMd);

  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "Tamil_Offline_Python_OCR_Suite.zip";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
