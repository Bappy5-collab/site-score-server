const PDFDocument = require('pdfkit');
const supabase = require('../config/supabase');
const path = require('path');
const os = require('os');
const fs = require('fs-extra');
const { createNotification } = require('./notificationController');
const { logActivity } = require('../utils/activityLogger');

// Fetch a single scan owned by the requesting user. Returns { scan, status }:
//   status 200 -> scan found and owned, 404 -> not found, 403 -> owned by someone else.
const getOwnedScan = async (scanId, userId) => {
  const { data: scan, error } = await supabase
    .from('scans')
    .select('*')
    .eq('_id', scanId)
    .maybeSingle();
  if (error) throw error;
  if (!scan) return { scan: null, status: 404 };
  if (String(scan.userId) !== String(userId)) return { scan: null, status: 403 };
  return { scan, status: 200 };
};

// Modern, brand-based (orange) report palette — light theme for clean printing.
const colors = {
  brand: '#F97316',
  brandDark: '#EA580C',
  ink: '#0F172A',
  body: '#334155',
  muted: '#8A94A6',
  line: '#E6E9F0',
  surface: '#F7F9FC',
  white: '#FFFFFF',
  track: '#E6E9F0',
  success: '#16A34A',
  warning: '#D97706',
  danger: '#DC2626',
};

const getScoreColor = (score) => {
  if (score >= 80) return colors.success;
  if (score >= 50) return colors.warning;
  return colors.danger;
};

const trunc = (s, n) => {
  const str = s == null ? '' : String(s);
  return str.length > n ? str.slice(0, n - 1) + '…' : str;
};

// @desc    Export scan as PDF (modern template)
// @route   GET /api/export/pdf/:scanId
// @access  Private
const exportPDF = async (req, res) => {
  try {
    const { scanId } = req.params;
    const userId = req.user._id;

    const { scan, status } = await getOwnedScan(scanId, userId);
    if (status === 404) return res.status(404).json({ message: 'Scan not found' });
    if (status === 403) return res.status(403).json({ message: 'Access denied' });

    const analyzedBy = req.user.name || 'You';
    const createdAt = scan.createdAt ? new Date(scan.createdAt) : new Date();

    const margin = 40;
    const pageWidth = 595;
    const contentWidth = pageWidth - margin * 2;

    const doc = new PDFDocument({ margin: 0, size: 'A4' });
    const filename = `scan-report-${scan._id}.pdf`;
    // Vercel's only writable directory is the OS temp dir; the project tree is
    // read-only at runtime. Write the PDF there, then stream it via res.download.
    const filePath = path.join(os.tmpdir(), filename);

    await fs.ensureDir(path.dirname(filePath));

    const writeStream = fs.createWriteStream(filePath);
    doc.pipe(writeStream);

    let y = 0;

    const perf = scan.performanceScore != null ? Number(scan.performanceScore) : 0;
    const seo = scan.seoScore != null ? Number(scan.seoScore) : 0;
    const sec = scan.securityScore != null ? Number(scan.securityScore) : 0;
    const overall = Math.round((perf + seo + sec) / 3);
    const rating = overall >= 80 ? 'Excellent' : overall >= 50 ? 'Good' : 'Needs Work';

    // ---- helpers ----
    const card = (x, yy, w, h, fill = colors.white) => {
      doc.lineWidth(1).roundedRect(x, yy, w, h, 12).fillAndStroke(fill, colors.line);
    };
    const sectionHeading = (label, yy) => {
      doc.roundedRect(margin, yy + 2, 3.5, 13, 1.75).fill(colors.brand);
      doc.fillColor(colors.ink).font('Helvetica-Bold').fontSize(12.5).text(label, margin + 12, yy);
      return yy + 24;
    };
    const ensureSpace = (need) => {
      if (y + need > 802) {
        doc.addPage();
        y = margin;
      }
    };

    // ----- Header band (brand gradient) -----
    const headerH = 96;
    const grad = doc.linearGradient(0, 0, pageWidth, headerH);
    grad.stop(0, colors.brand).stop(1, colors.brandDark);
    doc.rect(0, 0, pageWidth, headerH).fill(grad);

    // brand mark
    doc.save();
    doc.fillOpacity(0.18).roundedRect(margin, 30, 36, 36, 10).fill(colors.white);
    doc.restore();
    doc.fillColor(colors.white).font('Helvetica-Bold').fontSize(20).text('S', margin, 38, { width: 36, align: 'center' });

    doc.fillColor(colors.white).font('Helvetica-Bold').fontSize(20).text('SiteScore AI', margin + 48, 33);
    doc.save();
    doc.fillOpacity(0.9).fillColor(colors.white).font('Helvetica').fontSize(10).text('Website Analysis Report', margin + 48, 58);
    doc.restore();
    doc.fillColor(colors.white).font('Helvetica').fontSize(9).text(createdAt.toLocaleDateString(), margin, 36, { width: contentWidth, align: 'right' });
    doc.save();
    doc.fillOpacity(0.9).fillColor(colors.white).fontSize(9).text(`by ${analyzedBy}`, margin, 52, { width: contentWidth, align: 'right' });
    doc.restore();

    y = headerH + 26;

    // ----- Hero: overall score + website meta -----
    const heroH = 118;
    card(margin, y, contentWidth, heroH);
    // left: overall score
    doc.fillColor(colors.muted).font('Helvetica-Bold').fontSize(9).text('OVERALL SCORE', margin + 26, y + 22, { characterSpacing: 1 });
    doc.fillColor(getScoreColor(overall)).font('Helvetica-Bold').fontSize(48).text(String(overall), margin + 24, y + 36);
    const ovW = doc.widthOfString(String(overall));
    doc.fillColor(colors.muted).font('Helvetica').fontSize(12).text('/100', margin + 28 + ovW, y + 66);
    // rating chip
    const chipColor = getScoreColor(overall);
    doc.roundedRect(margin + 26, y + 90, doc.widthOfString(rating) + 22, 18, 9).fill(chipColor);
    doc.fillColor(colors.white).font('Helvetica-Bold').fontSize(9).text(rating, margin + 26, y + 95, { width: doc.widthOfString(rating) + 22, align: 'center' });

    // divider + right meta
    const rightX = margin + 190;
    doc.lineWidth(1).strokeColor(colors.line).moveTo(rightX - 22, y + 22).lineTo(rightX - 22, y + heroH - 22).stroke();
    doc.fillColor(colors.muted).font('Helvetica-Bold').fontSize(8).text('WEBSITE', rightX, y + 24, { characterSpacing: 1 });
    doc.fillColor(colors.ink).font('Helvetica-Bold').fontSize(11).text(trunc(scan.url, 58), rightX, y + 36, { width: contentWidth - (rightX - margin) - 24 });
    doc.fillColor(colors.muted).font('Helvetica-Bold').fontSize(8).text('TITLE', rightX, y + 62, { characterSpacing: 1 });
    doc.fillColor(colors.body).font('Helvetica').fontSize(9.5).text(trunc(scan.title || '—', 64), rightX, y + 74, { width: contentWidth - (rightX - margin) - 24 });
    doc.fillColor(colors.muted).font('Helvetica').fontSize(8).text(`Generated ${createdAt.toLocaleDateString()} · ${createdAt.toLocaleTimeString()}`, rightX, y + 96, { width: contentWidth - (rightX - margin) - 24 });

    y += heroH + 28;

    // ----- Detailed scores (3 cards) -----
    y = sectionHeading('Detailed Scores', y);
    const gap = 14;
    const cardWidth = (contentWidth - 2 * gap) / 3;
    const cardHeight = 96;
    const metrics = [
      { key: 'performanceScore', label: 'PERFORMANCE' },
      { key: 'seoScore', label: 'SEO' },
      { key: 'securityScore', label: 'SECURITY' },
    ];
    metrics.forEach((item, i) => {
      const score = scan[item.key] != null ? Number(scan[item.key]) : 0;
      const sc = getScoreColor(score);
      const cx = margin + i * (cardWidth + gap);
      card(cx, y, cardWidth, cardHeight, colors.surface);
      doc.circle(cx + 18, y + 21, 3).fill(sc);
      doc.fillColor(colors.muted).font('Helvetica-Bold').fontSize(8.5).text(item.label, cx + 28, y + 17, { characterSpacing: 0.5 });
      doc.fillColor(colors.ink).font('Helvetica-Bold').fontSize(30).text(String(score), cx + 16, y + 32);
      const nW = doc.widthOfString(String(score));
      doc.fillColor(colors.muted).font('Helvetica').fontSize(10).text('/100', cx + 20 + nW, y + 54);
      const barW = cardWidth - 32;
      const barX = cx + 16;
      const barY = y + 76;
      doc.roundedRect(barX, barY, barW, 5, 2.5).fill(colors.track);
      doc.roundedRect(barX, barY, Math.max(4, (score / 100) * barW), 5, 2.5).fill(sc);
    });
    y += cardHeight + 28;

    // ----- Website information -----
    const titleShown = trunc(scan.title || '—', 110);
    const descShown = trunc(scan.description || '—', 360);
    doc.font('Helvetica-Bold').fontSize(11);
    const titleH = doc.heightOfString(titleShown, { width: contentWidth - 48 });
    doc.font('Helvetica').fontSize(9.5);
    const descH = doc.heightOfString(descShown, { width: contentWidth - 48 });
    const infoTitleY = 28;
    const infoDescLabelY = infoTitleY + titleH + 12;
    const infoDescY = infoDescLabelY + 14;
    const infoH = infoDescY + descH + 16;
    ensureSpace(infoH + 30);
    y = sectionHeading('Website Information', y);
    card(margin, y, contentWidth, infoH, colors.surface);
    doc.roundedRect(margin, y + 12, 4, infoH - 24, 2).fill(colors.brand);
    doc.fillColor(colors.muted).font('Helvetica-Bold').fontSize(8).text('TITLE', margin + 24, y + 16, { characterSpacing: 0.5 });
    doc.fillColor(colors.ink).font('Helvetica-Bold').fontSize(11).text(titleShown, margin + 24, y + infoTitleY, { width: contentWidth - 48 });
    doc.fillColor(colors.muted).font('Helvetica-Bold').fontSize(8).text('DESCRIPTION', margin + 24, y + infoDescLabelY, { characterSpacing: 0.5 });
    doc.fillColor(colors.body).font('Helvetica').fontSize(9.5).text(descShown, margin + 24, y + infoDescY, { width: contentWidth - 48 });
    y += infoH + 26;

    // ----- Issues -----
    const issues = (scan.issues || []).slice(0, 10);
    if (issues.length > 0) {
      const h = 20 + issues.length * 17 + 8;
      ensureSpace(h + 30);
      y = sectionHeading('Issues Found', y);
      card(margin, y, contentWidth, h, colors.surface);
      doc.roundedRect(margin, y + 12, 4, h - 24, 2).fill(colors.danger);
      issues.forEach((issue, i) => {
        const iy = y + 16 + i * 17;
        doc.circle(margin + 28, iy + 6, 2).fill(colors.danger);
        doc.fillColor(colors.body).font('Helvetica').fontSize(9.5).text(trunc(issue, 96), margin + 38, iy, { width: contentWidth - 60, lineBreak: false });
      });
      y += h + 26;
    }

    // ----- AI Summary -----
    if (scan.aiSummary && scan.aiSummary.trim()) {
      const summaryShown = trunc(scan.aiSummary, 520);
      doc.font('Helvetica').fontSize(9.5);
      const sH = doc.heightOfString(summaryShown, { width: contentWidth - 48 });
      const h = sH + 32;
      ensureSpace(h + 30);
      y = sectionHeading('AI Summary', y);
      card(margin, y, contentWidth, h, colors.surface);
      doc.roundedRect(margin, y + 12, 4, h - 24, 2).fill(colors.brand);
      doc.fillColor(colors.body).font('Helvetica').fontSize(9.5).text(summaryShown, margin + 24, y + 16, { width: contentWidth - 48, align: 'left' });
      y += h + 26;
    }

    // ----- AI Suggestions -----
    const suggestions = (scan.aiSuggestions && scan.aiSuggestions.length > 0 ? scan.aiSuggestions : scan.aiRecommendations || []).slice(0, 8);
    if (suggestions.length > 0) {
      const h = 20 + suggestions.length * 18 + 8;
      ensureSpace(h + 30);
      y = sectionHeading('AI Suggestions', y);
      card(margin, y, contentWidth, h, colors.surface);
      doc.roundedRect(margin, y + 12, 4, h - 24, 2).fill(colors.brand);
      suggestions.forEach((s, i) => {
        const iy = y + 16 + i * 18;
        doc.circle(margin + 28, iy + 6, 2).fill(colors.brand);
        doc.fillColor(colors.body).font('Helvetica').fontSize(9.5).text(trunc(s, 92), margin + 38, iy, { width: contentWidth - 60, lineBreak: false });
      });
      y += h + 26;
    }

    // ----- Footer -----
    const fy = 802;
    doc.lineWidth(1).strokeColor(colors.line).moveTo(margin, fy).lineTo(pageWidth - margin, fy).stroke();
    doc.fillColor(colors.brand).font('Helvetica-Bold').fontSize(9).text('SiteScore AI', margin, fy + 12);
    doc.fillColor(colors.muted).font('Helvetica').fontSize(8).text(`Report generated on ${new Date().toLocaleDateString()}`, margin, fy + 12, { width: contentWidth, align: 'right' });
    doc.fillColor(colors.muted).font('Helvetica').fontSize(7.5).text('This report was generated automatically. Scores and suggestions are indicative.', margin, fy + 26, { width: contentWidth, align: 'center' });

    doc.end();

    writeStream.on('finish', () => {
      const io = req.app.get('io');
      const displayUrl = (scan.url || '').length > 40 ? scan.url.substring(0, 37) + '…' : (scan.url || '');
      createNotification(
        req.user._id,
        `Report downloaded: ${displayUrl || 'Website scan'}`,
        'success',
        '/reports',
        io
      ).catch(() => {});
      logActivity(req.user._id, 'report', 'Report downloaded', displayUrl || 'Website scan', { scanId: scan._id }, `/analyzer?scanId=${scan._id}`).catch(() => {});
      res.download(filePath, filename, (err) => {
        if (err) {
          console.error('Error sending file:', err);
          res.status(500).json({ message: 'Failed to download report' });
        }
      });
    });
  } catch (error) {
    console.error('Error exporting PDF:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Export scan as JSON
// @route   GET /api/export/json/:scanId
// @access  Private
const exportJSON = async (req, res) => {
  try {
    const { scanId } = req.params;
    const userId = req.user._id;

    const { scan, status } = await getOwnedScan(scanId, userId);
    if (status === 404) return res.status(404).json({ message: 'Scan not found' });
    if (status === 403) return res.status(403).json({ message: 'Access denied' });

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=scan-${scanId}.json`);
    res.json(scan);
  } catch (error) {
    console.error('Error exporting JSON:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Export scan as CSV
// @route   GET /api/export/csv/:scanId
// @access  Private
const exportCSV = async (req, res) => {
  try {
    const { scanId } = req.params;
    const userId = req.user._id;

    const { scan, status } = await getOwnedScan(scanId, userId);
    if (status === 404) return res.status(404).json({ message: 'Scan not found' });
    if (status === 403) return res.status(403).json({ message: 'Access denied' });

    // Create CSV content
    const csvRows = [
      ['Field', 'Value'],
      ['URL', scan.url],
      ['Title', scan.title || ''],
      ['Description', scan.description || ''],
      ['Performance Score', scan.performanceScore],
      ['SEO Score', scan.seoScore],
      ['Security Score', scan.securityScore],
      ['Created At', scan.createdAt ? new Date(scan.createdAt).toISOString() : ''],
    ];

    if (scan.issues && scan.issues.length > 0) {
      csvRows.push(['Issues', scan.issues.join('; ')]);
    }

    const csvSuggestions =
      scan.aiSuggestions && scan.aiSuggestions.length > 0 ? scan.aiSuggestions : scan.aiRecommendations || [];
    if (csvSuggestions.length > 0) {
      csvRows.push(['AI Suggestions', csvSuggestions.join('; ')]);
    }

    const csvContent = csvRows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=scan-${scanId}.csv`);
    res.send(csvContent);
  } catch (error) {
    console.error('Error exporting CSV:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

module.exports = { exportPDF, exportJSON, exportCSV };
