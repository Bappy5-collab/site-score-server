const supabase = require('../config/supabase');

// Get the chat row for (userId, scanId) — scanId null for the general chat —
// creating an empty one if it doesn't exist yet.
async function getOrCreateChat(userId, scanId) {
  let q = supabase.from('chats').select('*').eq('userId', userId);
  q = scanId === null ? q.is('scanId', null) : q.eq('scanId', scanId);
  const { data: existing } = await q.maybeSingle();
  if (existing) return existing;
  const { data: created, error } = await supabase
    .from('chats')
    .insert({ userId, scanId, messages: [] })
    .select()
    .single();
  if (error) throw error;
  return created;
}

// @desc    Get or create chat for a scan (or general chat when scanId is 'general')
// @route   GET /api/chat/:scanId
// @access  Private
const getChat = async (req, res) => {
  try {
    const { scanId } = req.params;
    const userId = req.user._id;

    if (scanId === 'general') {
      const chat = await getOrCreateChat(userId, null);
      return res.json(chat);
    }

    // Verify scan belongs to user
    const { data: scan } = await supabase
      .from('scans')
      .select('_id')
      .eq('_id', scanId)
      .eq('userId', userId)
      .maybeSingle();
    if (!scan) {
      return res.status(404).json({ message: 'Scan not found' });
    }

    const chat = await getOrCreateChat(userId, scanId);
    res.json(chat);
  } catch (error) {
    console.error('Error getting chat:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Send message in chat (scanId can be 'general' for chat without a scan)
// @route   POST /api/chat
// @access  Private
const sendMessage = async (req, res) => {
  try {
    const { scanId, message } = req.body;
    const userId = req.user._id;

    if (!message || !message.trim()) {
      return res.status(400).json({ message: 'Message is required' });
    }

    const isGeneral = !scanId || scanId === 'general';
    let scan = null;

    if (!isGeneral) {
      const { data } = await supabase
        .from('scans')
        .select('*')
        .eq('_id', scanId)
        .eq('userId', userId)
        .maybeSingle();
      if (!data) {
        return res.status(404).json({ message: 'Scan not found' });
      }
      scan = data;
    }

    const chat = await getOrCreateChat(userId, isGeneral ? null : scanId);
    const messages = Array.isArray(chat.messages) ? [...chat.messages] : [];

    messages.push({ role: 'user', content: message.trim(), timestamp: new Date().toISOString() });

    const aiResponse = isGeneral
      ? generateAIResponseGeneral(message.trim(), messages.slice(-10))
      : generateAIResponse(message.trim(), scan, messages.slice(-10));

    messages.push({ role: 'assistant', content: aiResponse, timestamp: new Date().toISOString() });

    const { data: updated, error } = await supabase
      .from('chats')
      .update({ messages })
      .eq('_id', chat._id)
      .select()
      .single();
    if (error) throw error;

    res.json(updated);
  } catch (error) {
    console.error('Error sending message:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Helper function to generate AI response (simulate)
const generateAIResponse = (message, scan, chatHistory = []) => {
  const lowerMessage = message.toLowerCase();
  const issues = scan.issues || [];
  
  // Get context from chat history (last 3 messages)
  const recentMessages = chatHistory.slice(-3);
  const conversationContext = recentMessages.map(m => m.content).join(' ').toLowerCase();

  // Performance related queries
  if (lowerMessage.includes('performance') || lowerMessage.includes('speed') || lowerMessage.includes('fast') || lowerMessage.includes('slow')) {
    const score = scan.performanceScore;
    let response = `Your website's performance score is ${score}/100. `;
    
    if (score >= 80) {
      response += 'Great job! Your site is performing well. ';
    } else if (score >= 60) {
      response += 'Your performance is decent but there\'s room for improvement. ';
    } else {
      response += 'Your performance needs significant improvement. ';
    }
    
    response += 'Here are specific recommendations:\n\n';
    response += '1. **Optimize Images**: Compress and use modern formats (WebP, AVIF)\n';
    response += '2. **Enable Browser Caching**: Reduce server load and improve load times\n';
    response += '3. **Use a CDN**: Distribute content globally for faster access\n';
    response += '4. **Minify CSS/JS**: Reduce file sizes\n';
    response += '5. **Lazy Loading**: Load images and content as needed\n\n';
    response += 'Would you like detailed steps for any of these?';
    
    return response;
  }

  // SEO related queries
  if (lowerMessage.includes('seo') || lowerMessage.includes('search') || lowerMessage.includes('ranking') || lowerMessage.includes('google')) {
    const score = scan.seoScore;
    let response = `Your SEO score is ${score}/100. `;
    
    if (score >= 80) {
      response += 'Excellent SEO foundation! ';
    } else if (score >= 60) {
      response += 'Good start, but you can improve further. ';
    } else {
      response += 'Your SEO needs attention. ';
    }
    
    response += 'Key improvements:\n\n';
    response += '1. **Meta Tags**: Add/optimize title and description tags\n';
    response += '2. **Keywords**: Research and implement relevant keywords\n';
    response += '3. **Mobile Responsiveness**: Ensure site works perfectly on mobile\n';
    response += '4. **Structured Data**: Add Schema.org markup\n';
    response += '5. **Internal Linking**: Create a logical site structure\n';
    response += '6. **Content Quality**: Create valuable, original content\n\n';
    response += 'I can help you with specific SEO strategies. What would you like to focus on?';
    
    return response;
  }

  // Security related queries
  if (lowerMessage.includes('security') || lowerMessage.includes('safe') || lowerMessage.includes('hack') || lowerMessage.includes('protect')) {
    const score = scan.securityScore;
    let response = `Your security score is ${score}/100. `;
    
    if (score >= 80) {
      response += 'Your site has good security measures. ';
    } else if (score >= 60) {
      response += 'Basic security is in place, but improvements are needed. ';
    } else {
      response += 'Your site needs immediate security improvements. ';
    }
    
    response += 'Critical security steps:\n\n';
    response += '1. **HTTPS**: Ensure SSL certificate is properly configured\n';
    response += '2. **Security Headers**: Add CSP, X-Frame-Options, HSTS\n';
    response += '3. **Regular Updates**: Keep all software and plugins updated\n';
    response += '4. **Strong Authentication**: Use 2FA and strong passwords\n';
    response += '5. **Backup Strategy**: Regular automated backups\n';
    response += '6. **Firewall**: Implement WAF (Web Application Firewall)\n\n';
    response += 'Which security area would you like to strengthen first?';
    
    return response;
  }

  // Issues/Problems queries
  if (lowerMessage.includes('issue') || lowerMessage.includes('problem') || lowerMessage.includes('error') || lowerMessage.includes('fix') || lowerMessage.includes('broken')) {
    if (issues.length > 0) {
      let response = `I found ${issues.length} issue${issues.length > 1 ? 's' : ''} in your scan:\n\n`;
      issues.slice(0, 5).forEach((issue, idx) => {
        response += `${idx + 1}. ${issue}\n`;
      });
      
      if (issues.length > 5) {
        response += `\n...and ${issues.length - 5} more issue${issues.length - 5 > 1 ? 's' : ''}.\n`;
      }
      
      response += '\n**Priority Fixes:**\n';
      response += '1. Address critical security issues first (HTTPS, headers)\n';
      response += '2. Fix performance bottlenecks (large images, slow scripts)\n';
      response += '3. Improve SEO basics (meta tags, mobile responsiveness)\n\n';
      response += 'Would you like step-by-step instructions for fixing any specific issue?';
      
      return response;
    }
    return 'Great news! No major issues found in your scan. Your website is performing well. Is there anything specific you\'d like to improve?';
  }

  // Score/Results queries
  if (lowerMessage.includes('score') || lowerMessage.includes('result') || lowerMessage.includes('how') || lowerMessage.includes('what')) {
    const overallScore = Math.round((scan.performanceScore + scan.seoScore + scan.securityScore) / 3);
    let response = `Here's a summary of your website analysis:\n\n`;
    response += `**Overall Score: ${overallScore}/100**\n\n`;
    response += `• Performance: ${scan.performanceScore}/100\n`;
    response += `• SEO: ${scan.seoScore}/100\n`;
    response += `• Security: ${scan.securityScore}/100\n\n`;
    
    if (overallScore >= 80) {
      response += '🎉 Excellent! Your website is in great shape. ';
    } else if (overallScore >= 60) {
      response += '👍 Good foundation, with room for improvement. ';
    } else {
      response += '⚠️ Your website needs attention in several areas. ';
    }
    
    response += `\n\n**Top Priority:** `;
    const scores = [
      { name: 'Performance', value: scan.performanceScore },
      { name: 'SEO', value: scan.seoScore },
      { name: 'Security', value: scan.securityScore }
    ];
    scores.sort((a, b) => a.value - b.value);
    response += `Focus on improving ${scores[0].name} (${scores[0].value}/100) first.\n\n`;
    response += 'What would you like to improve? I can provide detailed guidance.';
    
    return response;
  }

  // Greeting/General queries
  if (lowerMessage.includes('hi') || lowerMessage.includes('hello') || lowerMessage.includes('hey') || lowerMessage.includes('help')) {
    return `Hello! I'm here to help you improve your website. Your site "${scan.url}" has been analyzed.\n\n` +
           `**Quick Stats:**\n` +
           `• Performance: ${scan.performanceScore}/100\n` +
           `• SEO: ${scan.seoScore}/100\n` +
           `• Security: ${scan.securityScore}/100\n\n` +
           `You can ask me about:\n` +
           `• How to improve performance\n` +
           `• SEO optimization strategies\n` +
           `• Security best practices\n` +
           `• Fixing specific issues\n` +
           `• Understanding your scores\n\n` +
           `What would you like to know?`;
  }

  // Context-aware responses based on conversation
  if (conversationContext.includes('performance') || conversationContext.includes('speed')) {
    return `For performance improvements, I recommend:\n\n` +
           `1. **Image Optimization**: Your site likely has unoptimized images. Use tools like TinyPNG or ImageOptim.\n` +
           `2. **Caching**: Implement browser and server-side caching.\n` +
           `3. **Code Minification**: Minify CSS, JavaScript, and HTML.\n\n` +
           `Would you like detailed implementation steps?`;
  }

  if (conversationContext.includes('seo') || conversationContext.includes('search')) {
    return `For SEO improvements:\n\n` +
           `1. **Content Strategy**: Create high-quality, keyword-rich content.\n` +
           `2. **Technical SEO**: Fix crawl errors, improve site structure.\n` +
           `3. **Link Building**: Build quality backlinks from relevant sites.\n\n` +
           `Which area should we focus on?`;
  }

  // Default contextual response
  return `I understand you're asking about "${message}". Based on your scan results for ${scan.url}:\n\n` +
         `Your website scores:\n` +
         `• Performance: ${scan.performanceScore}/100\n` +
         `• SEO: ${scan.seoScore}/100\n` +
         `• Security: ${scan.securityScore}/100\n\n` +
         `I can help you with:\n` +
         `• Detailed explanations of your scores\n` +
         `• Step-by-step improvement guides\n` +
         `• Specific recommendations for your site\n` +
         `• Answering questions about web optimization\n\n` +
         `What specific area would you like to improve or learn more about?`;
};

// General chat (no scan) — advice about SEO, performance, security
const generateAIResponseGeneral = (message, chatHistory = []) => {
  const lowerMessage = message.toLowerCase();

  if (/hi|hello|hey|help|start/.test(lowerMessage)) {
    return `Hello! I'm your SiteScore AI assistant. You can ask me about:\n\n` +
           `• **Performance** — speed, Core Web Vitals, caching, images\n` +
           `• **SEO** — meta tags, keywords, mobile, structured data\n` +
           `• **Security** — HTTPS, headers, updates, backups\n\n` +
           `Run a scan in the Analyzer to get advice tailored to your website. Until then, I can give you general best practices. What would you like to know?`;
  }

  if (/performance|speed|fast|slow|core web vitals/.test(lowerMessage)) {
    return `**Performance tips (no scan yet):**\n\n` +
           `1. **Optimize images** — Use WebP/AVIF, compress with TinyPNG or similar.\n` +
           `2. **Enable caching** — Browser and server caching reduce load times.\n` +
           `3. **Minify CSS/JS** — Smaller files load faster.\n` +
           `4. **Use a CDN** — Serve static assets from edge locations.\n` +
           `5. **Lazy load** — Load images and below-fold content as needed.\n\n` +
           `Run a scan to see your site’s performance score and tailored fixes.`;
  }

  if (/seo|search|ranking|google|meta/.test(lowerMessage)) {
    return `**SEO tips (no scan yet):**\n\n` +
           `1. **Meta title & description** — Unique, keyword-rich, under 60/160 chars.\n` +
           `2. **Mobile-friendly** — Responsive design and fast mobile load.\n` +
           `3. **Structured data** — Schema.org markup for rich results.\n` +
           `4. **Internal linking** — Clear site structure and anchor text.\n` +
           `5. **Quality content** — Original, useful content that matches intent.\n\n` +
           `Run a scan to get your SEO score and page-specific suggestions.`;
  }

  if (/security|https|ssl|safe|hack|protect/.test(lowerMessage)) {
    return `**Security tips (no scan yet):**\n\n` +
           `1. **HTTPS** — Use a valid SSL certificate everywhere.\n` +
           `2. **Security headers** — CSP, X-Frame-Options, HSTS, X-Content-Type-Options.\n` +
           `3. **Updates** — Keep CMS, plugins, and server software updated.\n` +
           `4. **Strong auth** — Strong passwords and 2FA where possible.\n` +
           `5. **Backups** — Regular automated backups and tested restores.\n\n` +
           `Run a scan to see your security score and specific recommendations.`;
  }

  return `I’m your SiteScore AI assistant. I can help with **performance**, **SEO**, and **security** for websites.\n\n` +
         `• Run a scan in **Analyzer** to get scores and advice for your site.\n` +
         `• Or ask me for general tips (e.g. “How do I improve SEO?” or “Performance best practices”).\n\n` +
         `What would you like to know?`;
};

module.exports = { getChat, sendMessage };
