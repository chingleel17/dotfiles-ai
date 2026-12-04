---
name: read-pdf
description: Extract and process text from PDF files. Use this skill whenever the user mentions PDFs, reading documents, extracting content from PDFs, summarizing PDF files, organizing travel documents, itineraries, contracts, reports, or any scenario involving PDF text extraction. This skill is essential for tasks like "read this PDF", "what's in this PDF", "summarize this document", "extract the itinerary from the PDF", "organize my travel documents", or any request involving PDF content analysis. Always trigger this skill for PDF-related tasks, even if the user doesn't explicitly say "read" or "extract".
---

# Read PDF Skill

This skill enables Claude to efficiently extract, process, and present text content from PDF files. It supports various use cases including full text extraction, page range selection, keyword filtering, and automatic summarization.

## When to Use This Skill

Trigger this skill whenever the user needs to:
- Read or view the contents of a PDF file
- Extract text from a PDF document
- Summarize a PDF (travel itinerary, report, contract, etc.)
- Find specific information within a PDF using keywords
- Organize or analyze PDF documents
- Convert PDF content to a readable format
- Process travel documents, itineraries, receipts, or any other PDF

## Core Capabilities

1. **Full Text Extraction**: Extract all text from a PDF file
2. **Page Range Selection**: Extract specific pages (e.g., pages 1-5)
3. **Keyword Filtering**: Extract only pages containing specific keywords
4. **Summary Mode**: Generate concise summaries showing the first 10 lines of each page
5. **Chinese Support**: Handles Traditional and Simplified Chinese text
6. **Fallback Mechanism**: Automatically falls back to PyPDF2 if pdfplumber fails

## How to Use

### Step 1: Check Dependencies

The skill relies on the `extract_pdf.py` script located in the `scripts/` directory. Before running, ensure the required Python packages are installed:

```bash
pip install pdfplumber PyPDF2
```

If the packages are missing, the script will display installation instructions automatically.

### Step 2: Run the Extraction Script

The script supports multiple modes and options:

**Basic usage (extract all pages):**
```bash
python scripts/extract_pdf.py --file "path/to/document.pdf"
```

**Extract specific page range:**
```bash
python scripts/extract_pdf.py --file "path/to/document.pdf" --start 1 --end 5
```

**Filter by keywords (case-insensitive):**
```bash
python scripts/extract_pdf.py --file "path/to/document.pdf" --keywords "旅遊,行程,飯店"
```

**Summary mode (first 10 lines per page):**
```bash
python scripts/extract_pdf.py --file "path/to/document.pdf" --mode summary
```

**Combine options:**
```bash
python scripts/extract_pdf.py --file "path/to/document.pdf" --start 1 --end 10 --keywords "hotel,flight" --mode summary
```

### Step 3: Interpret and Present the Results

The script outputs extracted text to stdout with page markers like `--- Page 1 ---`. Your job is to:

1. **Read the extracted content** and understand its structure
2. **Organize the information** based on what the user is looking for:
   - For travel itineraries: Format as day-by-day schedule
   - For reports: Identify sections and key points
   - For contracts: Highlight important terms and conditions
   - For receipts: Extract transaction details
3. **Present in a user-friendly format**:
   - Use bullet points for lists
   - Use tables for structured data
   - Use headings to organize sections
   - Translate or explain if needed
4. **Summarize key information** at the top if the content is long

### Output Format Guidance

**For Travel Itineraries:**
```
📅 Day 1 (Date)
• Morning: Activity/Location
• Afternoon: Activity/Location
• Evening: Hotel Name, Address
• Meals: Breakfast, Lunch, Dinner details

📅 Day 2 (Date)
...
```

**For Reports/Documents:**
```
📄 Document Summary
Title: [extracted title]
Pages: [total pages]
Key Topics: [main topics found]

📌 Main Content:
Section 1: [summary]
Section 2: [summary]
...
```

**For Keyword Search Results:**
```
🔍 Found [X] pages containing keywords: [keywords]

Page 3:
[relevant excerpt]

Page 7:
[relevant excerpt]
```

## Best Practices

1. **Always verify the file path** exists before running the script
2. **Use summary mode first** for large documents to get an overview
3. **Use keywords** to narrow down content when looking for specific information
4. **Check for extraction errors**: Some PDFs (scanned images without OCR) may not extract well
5. **Format the output appropriately** based on the document type and user's needs
6. **Be proactive**: If the PDF contains important dates, locations, or contact information, highlight them
7. **Handle long content**: If the extracted text is very long (>2000 lines), consider:
   - Presenting a summary first
   - Asking the user if they want specific sections
   - Breaking down the content into logical chunks

## Handling Special Cases

**Scanned PDFs (Images):**
If the PDF is a scanned image without text layer, the script will return minimal or no text. In this case:
- Inform the user that the PDF appears to be a scanned image
- Suggest using OCR tools (Tesseract, Adobe Acrobat) or the `look_at` tool if available

**Password-Protected PDFs:**
The script cannot handle password-protected PDFs. If you encounter this:
- Inform the user the PDF is password-protected
- Ask them to provide an unlocked version or the password

**Mixed Language PDFs:**
The script handles mixed languages well. Preserve the original language in extraction and offer to translate if needed.

## Script Details

**Location:** `scripts/extract_pdf.py`

**Command-line Options:**
- `--file, -f`: Path to PDF file (required)
- `--start, -s`: Starting page number (1-indexed, optional)
- `--end, -e`: Ending page number (1-indexed, optional)
- `--keywords, -k`: Comma-separated keywords for filtering (optional)
- `--mode, -m`: Output mode - `summary` or `full` (default: full)

**Output:**
- Text content goes to stdout (you'll see it in the command output)
- Status messages and errors go to stderr
- Each page is marked with `--- Page N ---`
- Summary mode shows first 10 lines per page with line count indicator

**Dependencies:**
- `pdfplumber` (primary extraction engine)
- `PyPDF2` (fallback extraction engine)

## Example Workflow

**User says:** "我有一個河內旅遊的 PDF 文件在桌面，幫我整理一下行程"

**Your steps:**
1. Locate the PDF file (e.g., search Desktop for travel-related PDFs)
2. Run: `python scripts/extract_pdf.py --file "path/to/file.pdf" --mode summary`
3. Review the summary to understand the structure
4. If needed, run again with `--mode full` or specific page ranges
5. Extract key information: dates, locations, hotels, activities, meals
6. Format as a clean day-by-day itinerary with emojis and structure
7. Present to the user in an organized, easy-to-read format

## Troubleshooting

**"ERROR: Missing required packages"**
→ Run: `pip install pdfplumber PyPDF2`

**"ERROR: File not found"**
→ Verify the file path is correct and the file exists

**"No extractable text"**
→ The PDF may be a scanned image. Suggest OCR tools or the `look_at` tool.

**"pdfplumber failed, falling back to PyPDF2"**
→ This is normal. PyPDF2 will attempt extraction as a backup.

## Why This Matters

PDFs are ubiquitous but often difficult to work with programmatically. By using this skill, you provide the user with quick, accurate access to PDF content without requiring them to manually open and read through documents. This is especially valuable for:
- Quick reference to travel itineraries
- Extracting key information from long reports
- Finding specific content across multiple documents
- Converting PDF content to usable formats

Always aim to save the user time by presenting information clearly and highlighting what matters most to them.
