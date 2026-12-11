# தமிழ் ஆவணக் காப்பகம் (Tamil Archive OCR & Morphological Suite)
## 100% Offline Standalone Desktop Application & Python Executables

This standalone suite allows you to perform **high-precision Tamil OCR, multi-page Government Order parsing, BAMINI/TAM/TAB/Vaanavil font conversion, Sandhi normalization, and formatted Word (.docx) export completely offline** on your local machine without any cloud server, internet connection, or external API keys.

---

### 📂 Suite Contents

| File | Purpose |
| :--- | :--- |
| `desktop_app.py` | Full Graphical User Interface (GUI) Desktop Application (Tkinter/ttk). |
| `tamil_converter.py` | Standalone Python module for BAMINI, TAM, TAB, Vaanavil, TSCII $\leftrightarrow$ Unicode conversion & Sandhi correction. |
| `tamil_ocr_engine.py` | Offline Multi-page PDF renderer, image binarization & Tesseract OCR runner. |
| `tamil_docx_exporter.py` | Government Order `.docx` exporter with TAU-Marutham/Nirmala UI font styling. |
| `cli_batch.py` | Command-line script to batch convert folders of scanned PDFs/images. |
| `requirements.txt` | Minimal Python library dependencies. |
| `build_exe.py` / `build_exe.bat` | One-click script to compile into a single `Tamil_Archive_OCR_Studio.exe` for Windows. |

---

### 🚀 Quick Start (Running Locally)

#### 1. Install Dependencies
```bash
pip install -r requirements.txt
```

*(Optional for OCR)*: Install Tesseract with Tamil language data:
- **Windows**: Download Tesseract installer from UB-Mannheim (`tesseract-ocr-w64-setup.exe`) and check "Tamil" in additional scripts.
- **Ubuntu/Debian**: `sudo apt install tesseract-ocr tesseract-ocr-tam`
- **Mac**: `brew install tesseract tesseract-lang`

#### 2. Launch the Desktop GUI
```bash
python desktop_app.py
```

#### 3. Run Command-Line Batch Conversion
To convert a whole folder of scanned PDFs or images into `.docx`:
```bash
python cli_batch.py --input-dir ./my_scanned_orders --output-dir ./converted_docx --format docx
```
Add `--profile` to print, per PDF, how many pages took over 450 ms to OCR (`tamify_wheelbase_profiler.py`).
Pages are OCR'd one after another, so its recovery/efficiency numbers stay near 0 ms / 100% for now.

Tests: `python -m unittest test_wheelbase_profiler -v` (the OCR test skips if Tesseract is missing).

---

### 📦 Building a Single Standalone Windows `.exe` File

To create a single `.exe` file that runs on any Windows PC without requiring Python:

1. Double-click `build_exe.bat` (or run `python build_exe.py`).
2. Your standalone executable will be created inside the `dist/` folder:
   ```
   dist/Tamil_Archive_OCR_Studio.exe
   ```
3. Double-click `Tamil_Archive_OCR_Studio.exe` to run the application anywhere offline!
