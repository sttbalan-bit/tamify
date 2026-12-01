from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
ENGINE_DIR = ROOT / "python_offline_suite"
sys.path.insert(0, str(ENGINE_DIR))

from tamil_ocr_engine import parse_government_order_structure


GAZETTE_TEXT = """தமிழ்நாடு அரசு (GOVERNMENT OF TAMIL NADU)
தமிழ்நாடு அரசிதழ் / அரசிதழ் அறிவிக்கை (1968)
சென்னை, புதன்கிழமை, ஆகஸ்டு 14, 1968 (ஆவணி 29, ...)
வருவாய்த்துறை மற்றும் பொது நிருவாகம்
அறிவிக்கை எண்: 284 / 1968
1881-ஆம் ஆண்டின் செலாவணி முறிச் சட்டத்தின் (மத்தியச் சட்டம் XXVI/1881) 25-வது
பிரிவின் கீழ், தமிழக அரசு கீழ்க்கண்ட நாட்களை அரசுப் பொது விடுமுறை நாட்களாக
அறிவிக்கிறது.
"""


def test_gazette_metadata_extraction():
    result = parse_government_order_structure(
        GAZETTE_TEXT,
        "04_Madras_Govt_Gazette_1968_TestScan.pdf",
    )

    metadata = result["metadata"]

    assert metadata["department"] == "வருவாய்த்துறை மற்றும் பொது நிருவாகம்"
    assert metadata["orderNumber"] == "284 / 1968"
    assert metadata["place"] == "சென்னை"


def test_gazette_publication_date_extraction():
    result = parse_government_order_structure(
        GAZETTE_TEXT,
        "04_Madras_Govt_Gazette_1968_TestScan.pdf",
    )

    assert result["metadata"]["dateStr"] == "14-08-1968"


def test_gazette_structure_is_not_hardcoded_to_school_department():
    result = parse_government_order_structure(
        GAZETTE_TEXT,
        "04_Madras_Govt_Gazette_1968_TestScan.pdf",
    )

    assert result["metadata"]["department"] != "பள்ளிக் கல்வித்துறை"


def test_gazette_text_is_preserved():
    result = parse_government_order_structure(
        GAZETTE_TEXT,
        "04_Madras_Govt_Gazette_1968_TestScan.pdf",
    )

    assert "அறிவிக்கை எண்: 284 / 1968" in result["fullUnicodeText"]
    assert "வருவாய்த்துறை மற்றும் பொது நிருவாகம்" in result["fullUnicodeText"]


def test_gazette_parser_confidence():
    result = parse_government_order_structure(
        GAZETTE_TEXT,
        "04_Madras_Govt_Gazette_1968_TestScan.pdf",
    )

    assert result["overallConfidence"] >= 0.90
