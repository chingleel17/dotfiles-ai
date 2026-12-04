#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
PDF Text Extraction Tool
Supports full-text extraction, page range selection, keyword filtering, and summary mode.
"""

import sys
import argparse
import os


def check_dependencies():
    """Check if required packages are installed and provide installation instructions."""
    missing = []
    
    try:
        import pdfplumber
    except ImportError:
        missing.append('pdfplumber')
    
    try:
        import PyPDF2
    except ImportError:
        missing.append('PyPDF2')
    
    if missing:
        print(f"ERROR: Missing required packages: {', '.join(missing)}", file=sys.stderr)
        print("\nPlease install them using:", file=sys.stderr)
        print(f"  pip install {' '.join(missing)}", file=sys.stderr)
        sys.exit(1)


def extract_with_pdfplumber(pdf_path, start_page=None, end_page=None):
    """
    Extract text using pdfplumber (recommended for most PDFs).
    
    Args:
        pdf_path: Path to PDF file
        start_page: Starting page (1-indexed), None for first page
        end_page: Ending page (1-indexed), None for last page
    
    Returns:
        List of tuples: [(page_num, text), ...]
    """
    import pdfplumber
    
    results = []
    
    try:
        with pdfplumber.open(pdf_path) as pdf:
            total_pages = len(pdf.pages)
            
            # Convert to 0-indexed for pdfplumber
            start_idx = (start_page - 1) if start_page else 0
            end_idx = end_page if end_page else total_pages
            
            # Clamp to valid range
            start_idx = max(0, min(start_idx, total_pages - 1))
            end_idx = max(start_idx + 1, min(end_idx, total_pages))
            
            for i in range(start_idx, end_idx):
                page = pdf.pages[i]
                text = page.extract_text()
                if text:
                    results.append((i + 1, text))  # Return 1-indexed page numbers
                else:
                    results.append((i + 1, f"[Page {i+1} contains no extractable text]"))
        
        return results
    
    except Exception as e:
        print(f"ERROR: pdfplumber failed: {e}", file=sys.stderr)
        return None


def extract_with_pypdf2(pdf_path, start_page=None, end_page=None):
    """
    Fallback extraction using PyPDF2.
    
    Args:
        pdf_path: Path to PDF file
        start_page: Starting page (1-indexed)
        end_page: Ending page (1-indexed)
    
    Returns:
        List of tuples: [(page_num, text), ...]
    """
    import PyPDF2
    
    results = []
    
    try:
        with open(pdf_path, 'rb') as file:
            reader = PyPDF2.PdfReader(file)
            total_pages = len(reader.pages)
            
            # Convert to 0-indexed
            start_idx = (start_page - 1) if start_page else 0
            end_idx = end_page if end_page else total_pages
            
            # Clamp to valid range
            start_idx = max(0, min(start_idx, total_pages - 1))
            end_idx = max(start_idx + 1, min(end_idx, total_pages))
            
            for i in range(start_idx, end_idx):
                page = reader.pages[i]
                text = page.extract_text()
                if text:
                    results.append((i + 1, text))
                else:
                    results.append((i + 1, f"[Page {i+1} contains no extractable text]"))
        
        return results
    
    except Exception as e:
        print(f"ERROR: PyPDF2 failed: {e}", file=sys.stderr)
        return None


def filter_by_keywords(pages, keywords):
    """
    Filter pages that contain any of the specified keywords (case-insensitive).
    
    Args:
        pages: List of (page_num, text) tuples
        keywords: List of keyword strings
    
    Returns:
        Filtered list of (page_num, text) tuples
    """
    if not keywords:
        return pages
    
    keywords_lower = [k.lower() for k in keywords]
    filtered = []
    
    for page_num, text in pages:
        text_lower = text.lower()
        if any(keyword in text_lower for keyword in keywords_lower):
            filtered.append((page_num, text))
    
    return filtered


def generate_summary(pages, max_lines_per_page=10):
    """
    Generate a summary by taking the first few lines from each page.
    
    Args:
        pages: List of (page_num, text) tuples
        max_lines_per_page: Maximum lines to include per page
    
    Returns:
        Summary text
    """
    summary_parts = []
    
    for page_num, text in pages:
        lines = text.split('\n')
        # Filter out empty lines
        non_empty_lines = [line.strip() for line in lines if line.strip()]
        
        summary_lines = non_empty_lines[:max_lines_per_page]
        
        if summary_lines:
            summary_parts.append(f"--- Page {page_num} (Summary) ---")
            summary_parts.extend(summary_lines)
            if len(non_empty_lines) > max_lines_per_page:
                summary_parts.append(f"... ({len(non_empty_lines) - max_lines_per_page} more lines on this page)")
            summary_parts.append("")  # Blank line between pages
    
    return '\n'.join(summary_parts)


def format_full_output(pages):
    """
    Format full text output with page markers.
    
    Args:
        pages: List of (page_num, text) tuples
    
    Returns:
        Formatted full text
    """
    output_parts = []
    
    for page_num, text in pages:
        output_parts.append(f"--- Page {page_num} ---")
        output_parts.append(text)
        output_parts.append("")  # Blank line between pages
    
    return '\n'.join(output_parts)


def main():
    parser = argparse.ArgumentParser(
        description='Extract text from PDF files with support for page ranges, keywords, and summary mode.',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python extract_pdf.py --file document.pdf
  python extract_pdf.py --file document.pdf --start 1 --end 5
  python extract_pdf.py --file document.pdf --keywords "旅遊,行程" --mode summary
  python extract_pdf.py --file document.pdf --mode full
        """
    )
    
    parser.add_argument('--file', '-f', required=True, help='Path to PDF file')
    parser.add_argument('--start', '-s', type=int, help='Starting page number (1-indexed)')
    parser.add_argument('--end', '-e', type=int, help='Ending page number (1-indexed)')
    parser.add_argument('--keywords', '-k', help='Comma-separated keywords to filter pages')
    parser.add_argument('--mode', '-m', choices=['summary', 'full'], default='full',
                        help='Output mode: summary (first 10 lines per page) or full (complete text)')
    
    args = parser.parse_args()
    
    # Check dependencies
    check_dependencies()
    
    # Validate file exists
    if not os.path.exists(args.file):
        print(f"ERROR: File not found: {args.file}", file=sys.stderr)
        sys.exit(1)
    
    # Parse keywords
    keywords = None
    if args.keywords:
        keywords = [k.strip() for k in args.keywords.split(',') if k.strip()]
    
    # Try extraction with pdfplumber first
    print(f"Extracting text from: {args.file}", file=sys.stderr)
    if args.start or args.end:
        print(f"Page range: {args.start or 1} to {args.end or 'end'}", file=sys.stderr)
    if keywords:
        print(f"Filtering by keywords: {', '.join(keywords)}", file=sys.stderr)
    print(f"Mode: {args.mode}", file=sys.stderr)
    print("", file=sys.stderr)
    
    pages = extract_with_pdfplumber(args.file, args.start, args.end)
    
    if pages is None:
        print("Falling back to PyPDF2...", file=sys.stderr)
        pages = extract_with_pypdf2(args.file, args.start, args.end)
    
    if not pages:
        print("ERROR: Failed to extract text from PDF", file=sys.stderr)
        sys.exit(1)
    
    # Filter by keywords if specified
    if keywords:
        pages = filter_by_keywords(pages, keywords)
        if not pages:
            print(f"WARNING: No pages found containing keywords: {', '.join(keywords)}", file=sys.stderr)
            sys.exit(0)
    
    # Generate output based on mode
    if args.mode == 'summary':
        output = generate_summary(pages, max_lines_per_page=10)
    else:
        output = format_full_output(pages)
    
    # Output to stdout
    print(output)
    
    # Print statistics to stderr
    print("", file=sys.stderr)
    print(f"Extracted {len(pages)} page(s)", file=sys.stderr)


if __name__ == '__main__':
    main()
