const supabase = require('../config/supabase');

// @desc    Generate AI suggestions for a scan
// @route   POST /api/ai/suggestions
// @access  Private
const generateSuggestions = async (req, res) => {
  try {
    const { scanId } = req.body;

    if (!scanId) {
      return res.status(400).json({ message: 'Please provide a scanId' });
    }

    // Find the scan
    const { data: scan } = await supabase
      .from('scans')
      .select('*')
      .eq('_id', scanId)
      .eq('userId', req.user._id)
      .maybeSingle();

    if (!scan) {
      return res.status(404).json({ message: 'Scan not found' });
    }

    // Generate AI suggestions based on scan data
    const suggestions = [];

    // SEO suggestions
    if (scan.seoScore < 70) {
      if (!scan.description || scan.description === 'No description found') {
        suggestions.push('Add meta description to improve SEO');
      }
      if (!scan.title || scan.title === 'No title found') {
        suggestions.push('Add a proper title tag');
      }
      suggestions.push('Optimize heading structure (H1, H2, H3)');
      suggestions.push('Add structured data (Schema.org markup)');
    }

    // Performance suggestions
    if (scan.performanceScore < 70) {
      suggestions.push('Optimize image sizes and use modern formats (WebP)');
      suggestions.push('Enable browser caching');
      suggestions.push('Minify CSS and JavaScript files');
      suggestions.push('Use a Content Delivery Network (CDN)');
      suggestions.push('Implement lazy loading for images');
    }

    // Security suggestions
    if (scan.securityScore < 70) {
      if (!scan.url.startsWith('https://')) {
        suggestions.push('Use HTTPS to secure your website');
      }
      suggestions.push('Add Content Security Policy (CSP) header');
      suggestions.push('Add X-Frame-Options header');
      suggestions.push('Implement security headers (HSTS, X-Content-Type-Options)');
    }

    // General suggestions based on issues
    if (scan.issues && scan.issues.length > 0) {
      scan.issues.forEach((issue) => {
        if (issue.includes('alt tags')) {
          suggestions.push('Add alt text to all images for accessibility');
        }
        if (issue.includes('meta description')) {
          suggestions.push('Add a compelling meta description (120-160 characters)');
        }
        if (issue.includes('H1')) {
          suggestions.push('Ensure you have exactly one H1 tag per page');
        }
      });
    }

    // If no specific suggestions, add general ones
    if (suggestions.length === 0) {
      suggestions.push('Website is performing well! Keep monitoring for improvements');
      suggestions.push('Regularly update content to maintain SEO rankings');
      suggestions.push('Monitor website speed and performance metrics');
    }

    // Update scan with suggestions
    const { error } = await supabase
      .from('scans')
      .update({ aiSuggestions: suggestions })
      .eq('_id', scan._id);
    if (error) throw error;

    res.json({
      scanId: scan._id,
      suggestions,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = { generateSuggestions };
