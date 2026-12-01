"""
Tamil Archive OCR & Morphological Suite - Standalone Desktop Application
100% Offline Desktop GUI built with Python Tkinter & ttk.
Zero Cloud Server Dependencies.

Features:
- Single Document & Batch PDF/Image Offline OCR
- Legacy Font Conversion (BAMINI, TAM, TAB, Vaanavil, TSCII -> Unicode)
- Government Order (G.O.) Metadata & Table Extraction
- Export to Microsoft Word (.docx) with TAU-Marutham / Nirmala UI font styles
- Export to TXT, JSON, and Structured HTML
"""

import sys
import os
import threading
import json
from typing import List, Dict, Any, Optional

import tkinter as tk
from tkinter import ttk, filedialog, messagebox, scrolledtext

# Import our offline modules
from tamil_converter import convert_to_unicode, GOV_LEGAL_LEXICON
from tamil_ocr_engine import run_offline_ocr, preprocess_image_for_ocr
from tamil_docx_exporter import export_tamil_docx

class TamilOCRDesktopApp:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("தமிழ் ஆவணக் காப்பகம் - Offline Tamil OCR & Converter Suite v2.0")
        self.root.geometry("1100x750")
        self.root.minsize(900, 650)

        # Style configuration
        self.style = ttk.Style()
        self.style.theme_use("clam")

        # Color Palette
        self.bg_dark = "#0F172A"
        self.card_bg = "#1E293B"
        self.text_light = "#F8FAFC"
        self.accent_gold = "#F59E0B"
        self.accent_blue = "#3B82F6"

        self.root.configure(bg=self.bg_dark)

        # State Variables
        self.current_file_path: Optional[str] = None
        self.current_result: Optional[Dict[str, Any]] = None
        self.batch_files: List[str] = []
        self.is_processing = False

        self._build_ui()

    def _build_ui(self):
        # Header Banner
        header_frame = tk.Frame(self.root, bg="#1E293B", height=70, padx=20, pady=12)
        header_frame.pack(fill=tk.X, side=tk.TOP)

        lbl_title = tk.Label(
            header_frame,
            text="தமிழ் ஆவணக் காப்பக OCR & மாற்றகம் (Offline Desktop Suite)",
            font=("Nirmala UI", 16, "bold"),
            fg="#F8FAFC",
            bg="#1E293B"
        )
        lbl_title.pack(side=tk.LEFT)

        lbl_sub = tk.Label(
            header_frame,
            text="100% ஆஃப்லைன் • BAMINI / TAM / Unicode • அரசாணை DOCX",
            font=("Nirmala UI", 10),
            fg="#94A3B8",
            bg="#1E293B"
        )
        lbl_sub.pack(side=tk.LEFT, padx=15)

        lbl_status = tk.Label(
            header_frame,
            text="● ஆஃப்லைன் இயக்கத்தில் உள்ளது",
            font=("Nirmala UI", 9, "bold"),
            fg="#10B981",
            bg="#1E293B"
        )
        lbl_status.pack(side=tk.RIGHT)

        # Tab Control
        notebook = ttk.Notebook(self.root)
        notebook.pack(fill=tk.BOTH, expand=True, padx=12, pady=10)

        # Tab 1: Single Document OCR & Converter
        tab_single = tk.Frame(notebook, bg=self.bg_dark)
        notebook.add(tab_single, text="  📄 தனி ஆவணம் (Single Document)  ")
        self._build_single_tab(tab_single)

        # Tab 2: Batch Processing Queue
        tab_batch = tk.Frame(notebook, bg=self.bg_dark)
        notebook.add(tab_batch, text="  📚 தொகுதி ஆவணங்கள் (Batch Queue)  ")
        self._build_batch_tab(tab_batch)

        # Tab 3: Font & Encoding Converter
        tab_convert = tk.Frame(notebook, bg=self.bg_dark)
        notebook.add(tab_convert, text="  🔤 எழுத்துரு மாற்றகம் (Font Converter)  ")
        self._build_converter_tab(tab_convert)

        # Tab 4: Government Order Lexicon
        tab_lexicon = tk.Frame(notebook, bg=self.bg_dark)
        notebook.add(tab_lexicon, text="  📖 அரசு சொல்லகராதி (G.O. Lexicon)  ")
        self._build_lexicon_tab(tab_lexicon)

    # -------------------------------------------------------------
    # TAB 1: Single Document
    # -------------------------------------------------------------
    def _build_single_tab(self, parent: tk.Frame):
        paned = tk.PanedWindow(parent, orient=tk.HORIZONTAL, bg=self.bg_dark, sashwidth=4)
        paned.pack(fill=tk.BOTH, expand=True, padx=8, pady=8)

        # Left Panel: Input & Controls
        left_frame = tk.Frame(paned, bg="#1E293B", padx=14, pady=14)
        paned.add(left_frame, minsize=350)

        lbl_input = tk.Label(left_frame, text="1. ஆவணத் தேர்வு (Input File / Text)", font=("Nirmala UI", 12, "bold"), fg="#F8FAFC", bg="#1E293B")
        lbl_input.pack(anchor="w", pady=(0, 10))

        btn_browse = tk.Button(
            left_frame,
            text="📁 கோப்பைத் தேர்ந்தெடு (Browse PDF / Image / TXT)",
            font=("Nirmala UI", 10, "bold"),
            bg="#3B82F6",
            fg="white",
            relief=tk.FLAT,
            padx=12,
            pady=8,
            cursor="hand2",
            command=self._select_file
        )
        btn_browse.pack(fill=tk.X, pady=(0, 8))

        self.lbl_selected_file = tk.Label(
            left_frame,
            text="எந்தக் கோப்பும் தேர்ந்தெடுக்கப்படவில்லை",
            font=("Nirmala UI", 9),
            fg="#94A3B8",
            bg="#1E293B",
            wraplength=320,
            justify="left"
        )
        self.lbl_selected_file.pack(anchor="w", pady=(0, 12))

        # Encoding Selector
        lbl_enc = tk.Label(left_frame, text="எழுத்துரு குறியாக்கம் (Encoding Standard):", font=("Nirmala UI", 10), fg="#CBD5E1", bg="#1E293B")
        lbl_enc.pack(anchor="w", pady=(4, 2))

        self.var_encoding = tk.StringVar(value="AUTO_DETECT")
        enc_dropdown = ttk.Combobox(
            left_frame,
            textvariable=self.var_encoding,
            values=["AUTO_DETECT", "BAMINI", "TAM", "TAB", "VAANAVIL", "UNICODE"],
            state="readonly"
        )
        enc_dropdown.pack(fill=tk.X, pady=(0, 12))

        # Raw Text Input Box
        lbl_paste = tk.Label(left_frame, text="அல்லது மூல உரையை ஒட்டவும் (Or Paste Text):", font=("Nirmala UI", 10), fg="#CBD5E1", bg="#1E293B")
        lbl_paste.pack(anchor="w", pady=(4, 2))

        self.txt_raw_input = scrolledtext.ScrolledText(left_frame, height=8, bg="#0F172A", fg="#E2E8F0", insertbackground="white", font=("Nirmala UI", 10))
        self.txt_raw_input.pack(fill=tk.BOTH, expand=True, pady=(0, 12))

        # Run OCR / Convert Button
        self.btn_run_single = tk.Button(
            left_frame,
            text="⚡ ஆஃப்லைன் OCR & மாற்றுக (Run Offline OCR)",
            font=("Nirmala UI", 11, "bold"),
            bg="#F59E0B",
            fg="#0F172A",
            relief=tk.FLAT,
            padx=12,
            pady=10,
            cursor="hand2",
            command=self._run_single_process
        )
        self.btn_run_single.pack(fill=tk.X)

        # Right Panel: Output & Export
        right_frame = tk.Frame(paned, bg="#1E293B", padx=14, pady=14)
        paned.add(right_frame, minsize=450)

        lbl_out = tk.Label(right_frame, text="2. யூனிகோட் முடிவு & முன்னோட்டம் (Unicode Output)", font=("Nirmala UI", 12, "bold"), fg="#F8FAFC", bg="#1E293B")
        lbl_out.pack(anchor="w", pady=(0, 10))

        self.txt_output = scrolledtext.ScrolledText(right_frame, bg="#0F172A", fg="#F8FAFC", insertbackground="white", font=("Nirmala UI", 11))
        self.txt_output.pack(fill=tk.BOTH, expand=True, pady=(0, 10))

        # Export Buttons Bar
        export_bar = tk.Frame(right_frame, bg="#1E293B")
        export_bar.pack(fill=tk.X)

        btn_export_docx = tk.Button(
            export_bar,
            text="📥 Word (.docx) ஆக சேமி",
            font=("Nirmala UI", 10, "bold"),
            bg="#2563EB",
            fg="white",
            relief=tk.FLAT,
            padx=10,
            pady=6,
            cursor="hand2",
            command=self._export_to_docx
        )
        btn_export_docx.pack(side=tk.LEFT, padx=(0, 6))

        btn_export_txt = tk.Button(
            export_bar,
            text="📄 உரை (.txt) சேமி",
            font=("Nirmala UI", 10),
            bg="#475569",
            fg="white",
            relief=tk.FLAT,
            padx=10,
            pady=6,
            cursor="hand2",
            command=self._export_to_txt
        )
        btn_export_txt.pack(side=tk.LEFT, padx=(0, 6))

        btn_copy = tk.Button(
            export_bar,
            text="📋 நகலெடு (Copy)",
            font=("Nirmala UI", 10),
            bg="#475569",
            fg="white",
            relief=tk.FLAT,
            padx=10,
            pady=6,
            cursor="hand2",
            command=self._copy_output
        )
        btn_copy.pack(side=tk.RIGHT)

    def _select_file(self):
        file_path = filedialog.askopenfilename(
            title="தமிழ் ஆவணத்தைத் தேர்ந்தெடுக்கவும்",
            filetypes=[
                ("All Supported Files", "*.pdf;*.png;*.jpg;*.jpeg;*.txt;*.tiff;*.bmp;*.webp"),
                ("PDF Documents", "*.pdf"),
                ("Images", "*.png;*.jpg;*.jpeg;*.tiff;*.bmp;*.webp"),
                ("Text Files", "*.txt")
            ]
        )
        if file_path:
            self.current_file_path = file_path
            self.lbl_selected_file.config(text=f"தேர்ந்தெடுக்கப்பட்டது: {os.path.basename(file_path)}")

    def _run_single_process(self):
        if self.is_processing:
            return

        raw_text_val = self.txt_raw_input.get("1.0", tk.END).strip()
        if not self.current_file_path and not raw_text_val:
            messagebox.showwarning("எச்சரிக்கை", "தயவுசெய்து ஒரு கோப்பைத் தேர்ந்தெடுக்கவும் அல்லது உரையை ஒட்டவும்.")
            return

        self.is_processing = True
        self.btn_run_single.config(text="⏳ செயலாக்கப்படுகிறது (Processing Offline)...", state=tk.DISABLED)

        def worker():
            try:
                if self.current_file_path:
                    res = run_offline_ocr(self.current_file_path, self.var_encoding.get())
                else:
                    converted, enc, conf = convert_to_unicode(raw_text_val, self.var_encoding.get())
                    lines = [{"lineNumber": i+1, "type": "PARAGRAPH", "tamilText": l} for i, l in enumerate(converted.split("\n"))]
                    res = {
                        "metadata": {"documentTitle": "தமிழ் ஆவணம்", "pageCount": 1},
                        "fullUnicodeText": converted,
                        "lines": lines,
                        "tables": [],
                        "detectedEncoding": enc,
                        "overallConfidence": conf
                    }

                self.current_result = res
                self.root.after(0, lambda: self._update_single_output(res))
            except Exception as e:
                self.root.after(0, lambda: messagebox.showerror("பிழை", f"செயலாக்கத்தில் பிழை ஏற்பட்டது:\n{str(e)}"))
            finally:
                self.is_processing = False
                self.root.after(0, lambda: self.btn_run_single.config(text="⚡ ஆஃப்லைன் OCR & மாற்றுக (Run Offline OCR)", state=tk.NORMAL))

        threading.Thread(target=worker, daemon=True).start()

    def _update_single_output(self, result: Dict[str, Any]):
        self.txt_output.delete("1.0", tk.END)
        self.txt_output.insert(tk.END, result.get("fullUnicodeText", ""))
        enc = result.get("detectedEncoding", "UNICODE")
        conf = int(result.get("overallConfidence", 1.0) * 100)
        messagebox.showinfo("வெற்றி", f"ஆவணம் வெற்றிகரமாக மாற்றப்பட்டது!\nஎழுத்துரு: {enc}\nநம்பகத்தன்மை: {conf}%")

    def _export_to_docx(self):
        if not self.current_result:
            messagebox.showwarning("எச்சரிக்கை", "முதலில் ஆவணத்தை செயலாக்கவும்.")
            return
        
        save_path = filedialog.asksaveasfilename(
            defaultextension=".docx",
            filetypes=[("Word Document", "*.docx")],
            title="Word ஆவணமாக சேமி"
        )
        if save_path:
            try:
                export_tamil_docx(
                    output_path=save_path,
                    metadata=self.current_result.get("metadata", {}),
                    lines=self.current_result.get("lines", []),
                    tables=self.current_result.get("tables", [])
                )
                messagebox.showinfo("வெற்றி", f"Word ஆவணம் வெற்றிகரமாக சேமிக்கப்பட்டது:\n{save_path}")
            except Exception as e:
                messagebox.showerror("பிழை", f"DOCX சேமிப்பதில் பிழை:\n{str(e)}")

    def _export_to_txt(self):
        text = self.txt_output.get("1.0", tk.END).strip()
        if not text:
            messagebox.showwarning("எச்சரிக்கை", "உரை எதுவும் இல்லை.")
            return
        
        save_path = filedialog.asksaveasfilename(
            defaultextension=".txt",
            filetypes=[("Text File", "*.txt")],
            title="உரைக் கோப்பாக சேமி"
        )
        if save_path:
            with open(save_path, "w", encoding="utf-8") as f:
                f.write(text)
            messagebox.showinfo("வெற்றி", f"உரைக் கோப்பு சேமிக்கப்பட்டது:\n{save_path}")

    def _copy_output(self):
        text = self.txt_output.get("1.0", tk.END).strip()
        if text:
            self.root.clipboard_clear()
            self.root.clipboard_append(text)
            messagebox.showinfo("நகலெடுக்கப்பட்டது", "உரை கிளிப்போர்டில் நகலெடுக்கப்பட்டது!")

    # -------------------------------------------------------------
    # TAB 2: Batch Processing Queue
    # -------------------------------------------------------------
    def _build_batch_tab(self, parent: tk.Frame):
        frame = tk.Frame(parent, bg=self.bg_dark, padx=12, pady=12)
        frame.pack(fill=tk.BOTH, expand=True)

        top_bar = tk.Frame(frame, bg=self.bg_dark)
        top_bar.pack(fill=tk.X, pady=(0, 10))

        btn_add_files = tk.Button(
            top_bar,
            text="➕ கோப்புகளைச் சேர் (Add Files)",
            font=("Nirmala UI", 10, "bold"),
            bg="#3B82F6",
            fg="white",
            relief=tk.FLAT,
            padx=10,
            pady=6,
            command=self._batch_add_files
        )
        btn_add_files.pack(side=tk.LEFT, padx=(0, 8))

        btn_add_folder = tk.Button(
            top_bar,
            text="📁 கோப்புறையைச் சேர் (Add Folder)",
            font=("Nirmala UI", 10),
            bg="#475569",
            fg="white",
            relief=tk.FLAT,
            padx=10,
            pady=6,
            command=self._batch_add_folder
        )
        btn_add_folder.pack(side=tk.LEFT, padx=(0, 8))

        btn_clear = tk.Button(
            top_bar,
            text="🗑️ பட்டியலை அழி (Clear)",
            font=("Nirmala UI", 10),
            bg="#EF4444",
            fg="white",
            relief=tk.FLAT,
            padx=10,
            pady=6,
            command=self._batch_clear
        )
        btn_clear.pack(side=tk.LEFT)

        # Batch Treeview List
        cols = ("No", "File Name", "Size", "Status")
        self.tree_batch = ttk.Treeview(frame, columns=cols, show="headings", height=12)
        self.tree_batch.heading("No", text="எண்")
        self.tree_batch.heading("File Name", text="கோப்பின் பெயர்")
        self.tree_batch.heading("Size", text="அளவு (KB)")
        self.tree_batch.heading("Status", text="நிலை")

        self.tree_batch.column("No", width=50, anchor="center")
        self.tree_batch.column("File Name", width=450)
        self.tree_batch.column("Size", width=100, anchor="center")
        self.tree_batch.column("Status", width=150, anchor="center")

        self.tree_batch.pack(fill=tk.BOTH, expand=True, pady=(0, 10))

        # Progress bar & Start Button
        bottom_bar = tk.Frame(frame, bg=self.bg_dark)
        bottom_bar.pack(fill=tk.X)

        self.progress_batch = ttk.Progressbar(bottom_bar, orient=tk.HORIZONTAL, mode="determinate")
        self.progress_batch.pack(fill=tk.X, pady=(0, 8))

        self.btn_start_batch = tk.Button(
            bottom_bar,
            text="🚀 அனைத்தையும் மாற்றி DOCX ஆக சேமி (Start Batch Convert)",
            font=("Nirmala UI", 11, "bold"),
            bg="#10B981",
            fg="white",
            relief=tk.FLAT,
            padx=14,
            pady=10,
            command=self._start_batch_processing
        )
        self.btn_start_batch.pack(fill=tk.X)

    def _batch_add_files(self):
        files = filedialog.askopenfilenames(
            title="தொகுதி ஆவணங்களைத் தேர்ந்தெடுக்கவும்",
            filetypes=[("Documents", "*.pdf;*.png;*.jpg;*.jpeg;*.txt")]
        )
        for f in files:
            if f not in self.batch_files:
                self.batch_files.append(f)
                size_kb = round(os.path.getsize(f) / 1024, 1)
                self.tree_batch.insert("", tk.END, values=(len(self.batch_files), os.path.basename(f), size_kb, "காத்திருக்கிறது (Queued)"))

    def _batch_add_folder(self):
        folder = filedialog.askdirectory(title="கோப்புறையைத் தேர்ந்தெடுக்கவும்")
        if folder:
            for root, _, files in os.walk(folder):
                for f in files:
                    ext = os.path.splitext(f)[1].lower()
                    if ext in ['.pdf', '.png', '.jpg', '.jpeg', '.txt']:
                        full_path = os.path.join(root, f)
                        if full_path not in self.batch_files:
                            self.batch_files.append(full_path)
                            size_kb = round(os.path.getsize(full_path) / 1024, 1)
                            self.tree_batch.insert("", tk.END, values=(len(self.batch_files), f, size_kb, "காத்திருக்கிறது (Queued)"))

    def _batch_clear(self):
        self.batch_files.clear()
        for item in self.tree_batch.get_children():
            self.tree_batch.delete(item)

    def _start_batch_processing(self):
        if not self.batch_files:
            messagebox.showwarning("எச்சரிக்கை", "பட்டியலில் எந்தக் கோப்பும் இல்லை.")
            return

        out_dir = filedialog.askdirectory(title="வெளியீட்டு கோப்புறையைத் தேர்ந்தெடுக்கவும் (Select Output Folder)")
        if not out_dir:
            return

        self.btn_start_batch.config(state=tk.DISABLED, text="⏳ தொகுதி செயலாக்கப்படுகிறது...")
        self.progress_batch["maximum"] = len(self.batch_files)
        self.progress_batch["value"] = 0

        def worker():
            tree_items = self.tree_batch.get_children()
            for idx, file_path in enumerate(self.batch_files):
                try:
                    self.tree_batch.item(tree_items[idx], values=(idx+1, os.path.basename(file_path), round(os.path.getsize(file_path)/1024, 1), "செயலாக்கப்படுகிறது..."))
                    res = run_offline_ocr(file_path, "AUTO_DETECT")
                    
                    base_name = os.path.splitext(os.path.basename(file_path))[0]
                    docx_out = os.path.join(out_dir, f"{base_name}_Converted.docx")
                    
                    export_tamil_docx(
                        output_path=docx_out,
                        metadata=res.get("metadata", {}),
                        lines=res.get("lines", []),
                        tables=res.get("tables", [])
                    )
                    self.tree_batch.item(tree_items[idx], values=(idx+1, os.path.basename(file_path), round(os.path.getsize(file_path)/1024, 1), "முடிந்தது (Done)"))
                except Exception as e:
                    self.tree_batch.item(tree_items[idx], values=(idx+1, os.path.basename(file_path), round(os.path.getsize(file_path)/1024, 1), "தோல்வி (Failed)"))
                
                self.progress_batch["value"] = idx + 1
            
            self.root.after(0, lambda: messagebox.showinfo("முடிந்தது", f"அனைத்து ஆவணங்களும் வெற்றிகரமாக மாற்றப்பட்டு சேமிக்கப்பட்டன:\n{out_dir}"))
            self.root.after(0, lambda: self.btn_start_batch.config(state=tk.NORMAL, text="🚀 அனைத்தையும் மாற்றி DOCX ஆக சேமி (Start Batch Convert)"))

        threading.Thread(target=worker, daemon=True).start()

    # -------------------------------------------------------------
    # TAB 3: Direct Font Converter
    # -------------------------------------------------------------
    def _build_converter_tab(self, parent: tk.Frame):
        frame = tk.Frame(parent, bg=self.bg_dark, padx=14, pady=14)
        frame.pack(fill=tk.BOTH, expand=True)

        lbl_info = tk.Label(
            frame,
            text="பழைய BAMINI / TAM / TAB / Vaanavil எழுத்துரு உரையை நேரடியாக யூனிகோடாக மாற்றவும்:",
            font=("Nirmala UI", 11, "bold"),
            fg="#F8FAFC",
            bg=self.bg_dark
        )
        lbl_info.pack(anchor="w", pady=(0, 10))

        # Split Input & Output
        paned = tk.PanedWindow(frame, orient=tk.HORIZONTAL, bg=self.bg_dark, sashwidth=4)
        paned.pack(fill=tk.BOTH, expand=True, pady=(0, 10))

        # Left Text
        f_left = tk.Frame(paned, bg="#1E293B", padx=8, pady=8)
        paned.add(f_left)
        lbl_in = tk.Label(f_left, text="பழைய உரை (Legacy Font Text e.g. Bamini):", font=("Nirmala UI", 10), fg="#94A3B8", bg="#1E293B")
        lbl_in.pack(anchor="w", pady=(0, 4))
        self.txt_conv_in = scrolledtext.ScrolledText(f_left, bg="#0F172A", fg="#F8FAFC", font=("Nirmala UI", 11))
        self.txt_conv_in.pack(fill=tk.BOTH, expand=True)

        # Right Text
        f_right = tk.Frame(paned, bg="#1E293B", padx=8, pady=8)
        paned.add(f_right)
        lbl_out = tk.Label(f_right, text="நவீன யூனிகோட் உரை (Unicode Output):", font=("Nirmala UI", 10), fg="#94A3B8", bg="#1E293B")
        lbl_out.pack(anchor="w", pady=(0, 4))
        self.txt_conv_out = scrolledtext.ScrolledText(f_right, bg="#0F172A", fg="#F8FAFC", font=("Nirmala UI", 11))
        self.txt_conv_out.pack(fill=tk.BOTH, expand=True)

        # Convert Actions
        btn_bar = tk.Frame(frame, bg=self.bg_dark)
        btn_bar.pack(fill=tk.X)

        btn_do_conv = tk.Button(
            btn_bar,
            text="🔄 யூனிகோடாக மாற்று (Convert to Unicode)",
            font=("Nirmala UI", 11, "bold"),
            bg="#3B82F6",
            fg="white",
            relief=tk.FLAT,
            padx=14,
            pady=8,
            command=self._do_direct_conversion
        )
        btn_do_conv.pack(side=tk.LEFT)

    def _do_direct_conversion(self):
        in_text = self.txt_conv_in.get("1.0", tk.END).strip()
        if in_text:
            converted, enc, _ = convert_to_unicode(in_text, "AUTO_DETECT")
            self.txt_conv_out.delete("1.0", tk.END)
            self.txt_conv_out.insert(tk.END, converted)

    # -------------------------------------------------------------
    # TAB 4: Government Order Lexicon
    # -------------------------------------------------------------
    def _build_lexicon_tab(self, parent: tk.Frame):
        frame = tk.Frame(parent, bg=self.bg_dark, padx=14, pady=14)
        frame.pack(fill=tk.BOTH, expand=True)

        lbl_info = tk.Label(
            frame,
            text="தமிழ்நாடு அரசு ஆணைகள் & சட்ட ஆவணங்களின் சொல்லகராதி (120+ Terms):",
            font=("Nirmala UI", 11, "bold"),
            fg="#F8FAFC",
            bg=self.bg_dark
        )
        lbl_info.pack(anchor="w", pady=(0, 10))

        cols = ("Tamil Term", "English Meaning", "Category", "Root")
        tree_lex = ttk.Treeview(frame, columns=cols, show="headings", height=15)
        tree_lex.heading("Tamil Term", text="தமிழ் சொல்")
        tree_lex.heading("English Meaning", text="ஆங்கில விளக்கம்")
        tree_lex.heading("Category", text="வகை")
        tree_lex.heading("Root", text="வேர்ச்சொல்")

        tree_lex.column("Tamil Term", width=180)
        tree_lex.column("English Meaning", width=300)
        tree_lex.column("Category", width=180)
        tree_lex.column("Root", width=160)

        for term, data in GOV_LEGAL_LEXICON.items():
            tree_lex.insert("", tk.END, values=(term, data["meaningEn"], data["category"], data["root"]))

        tree_lex.pack(fill=tk.BOTH, expand=True)

def main():
    root = tk.Tk()
    app = TamilOCRDesktopApp(root)
    root.mainloop()

if __name__ == "__main__":
    main()
