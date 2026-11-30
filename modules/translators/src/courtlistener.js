/*SHARED*/

// CourtListener court documents (www.courtlistener.com/docket/<docket id>/<entry>/<slug>/ and .../<entry>/<attachment>/<slug>/): a paper from a docket
// (a complaint, a motion, an order), saved as a Case named for the paper and the case ("Reply: Nippon Life Insurance Company of America v. OpenAI
// Foundation"), the way the Bloomberg Law translator saves them: the court in Court, the docket number, the date of filing, and the jurisdiction and
// filing date in the Extra block. The page is server-rendered:
//
//   h3                                             "Document #37" (the entry number)
//   h4                                             "District Court, N.D. Illinois"
//   .meta-data-header / .meta-data-value           "Docket Number:", "Citation:" ("Nippon Life Insurance Company of America v. OpenAI Foundation,
//                                                  1:26-cv-02448, (N.D. Ill. Jul 17, 2026) ECF No. 37"), "Date Filed:"
//   .well h4 + p                                   the docket text ("REPLY by OpenAI Foundation ... to MOTION TO DISMISS ... 14 (Flynn, John) (Entered: 07/17/2026)")
//   a[href*="storage.courtlistener.com/recap/"]    "Download PDF"
//   .dropdown-menu a[href*="/docket/"]             the "Attachments" menu of an entry with exhibits: "Entry 15" (current), "Att. 1 — Declaration of Joshua Baskin"
//   #text pre                                      the PDF's text: "Case: 1:26-cv-02448 Document #: 37 Filed: 07/17/26 Page 1 of 26"
//
// An entry's page saves the paper and the PDFs of its attachments (each attachment's own page is read for its PDF address); an attachment's page
// saves that attachment alone.

var DOCUMENT_URL = /^https?:\/\/(?:www\.)?courtlistener\.com\/docket\/\d+\/(\d+)\/(?:(\d+)\/)?[^/]+\/?(?:[?#].*)?$/;
var CITATION = /^(.+?),\s+(\S+),\s+\((.+?)\s+((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},\s+\d{4})\)\s+ECF No\.\s+(\d+)\s*$/;
var PDF_LINK = 'a[href*="storage.courtlistener.com/recap/"][href$=".pdf"]';

function metaValue(doc, label) {
	var heads = doc.querySelectorAll('.meta-data-header');
	for (var i = 0; i < heads.length; i++) {
		if (squash(heads[i].textContent).replace(/:$/, '') === label) {
			var v = heads[i].parentNode && heads[i].parentNode.querySelector('.meta-data-value');
			return v ? squash(v.textContent) : '';
		}
	}
	return '';
}

// "REPLY by X to MOTION ..." -> "Reply"; "MOTION to Dismiss for Failure to State a Claim by X" -> "Motion to Dismiss for Failure to State a Claim"
function paperFromDescription(text) {
	var t = squash(text).replace(/\s*\((?:Entered|Attachments?):.*$/i, '');
	t = t.replace(/\s+(?:by|filed by|against)\s.*$/i, '').replace(/\s+\d+\s*(?:\(.*)?$/, '').replace(/\s+(?:signed|entered)$/i, '');
	if (t.length > 100) t = t.slice(0, 100).replace(/\s+\S*$/, '');
	if (!t) return '';
	if (t === t.toUpperCase()) t = t.toLowerCase();
	return t.charAt(0).toUpperCase() + t.slice(1);
}

// The entries of the Attachments menu: [{ number, title, url }] (the entry itself is listed as "Entry N" and has no number)
function attachmentList(doc) {
	var out = [], links = doc.querySelectorAll('.dropdown-menu a[href*="/docket/"]');
	for (var i = 0; i < links.length; i++) {
		var text = squash(links[i].textContent), m = /^Att\.\s*(\d+)\s*(?:[—–-]\s*(.*))?$/.exec(text);
		if (m) out.push({ number: m[1], title: squash(m[2] || ''), url: links[i].href });
	}
	return out;
}

function readDocument(doc, url) {
	var u = DOCUMENT_URL.exec(url);
	if (!u || !doc.querySelector('.meta-data-header')) return null;
	var cite = CITATION.exec(metaValue(doc, 'Citation').replace(/\s+/g, ' '));
	if (!cite) return null;
	var pdf = doc.querySelector(PDF_LINK), text = doc.querySelector('#text pre, #opinion-content pre'), pages = text ? /\bPage\s+1\s+of\s+(\d+)/.exec(text.textContent) : null;
	var description = doc.querySelector('.well p'), atts = attachmentList(doc), current = u[2] || '', title = '';
	if (current) {
		for (var i = 0; i < atts.length; i++) if (atts[i].number === current) title = atts[i].title;
	}
	return { caseName: cite[1], docket: cite[2], court: cite[3], date: findDate(cite[4]), entry: u[1], attachment: current, attachmentTitle: title,
		paper: current ? title : paperFromDescription(description ? description.textContent : ''), pdf: pdf ? pdf.href : '', pages: pages ? pages[1] : '',
		attachments: current ? [] : atts, url: url.replace(/[?#].*$/, '') };
}

function detectWeb(doc, url) {
	return readDocument(doc, url) ? 'case' : false;
}

async function doWeb(doc, url) {
	await scrape(doc, url);
}

async function scrape(doc, url) {
	var d = readDocument(doc, url);
	if (!d) throw new Error('CourtListener: not a docket document');
	var name = (d.paper ? d.paper + ': ' : '') + d.caseName;
	var item = buildItem({ kind: 'case', name: name, volume: '', reporter: '', page: '', court: d.court, date: d.date }, { docket: d.docket, court: d.court });
	item.url = d.url;
	item.libraryCatalog = 'CourtListener';
	var extra = ['Docket Entry: ' + d.entry];
	if (d.attachment) extra.push('Attachment: ' + d.attachment + (d.attachmentTitle ? ': ' + d.attachmentTitle : ''));
	if (d.pages) extra.push('Pages: ' + d.pages);
	item.extra = (item.extra ? item.extra + '\n' : '') + extra.join('\n');
	if (d.pdf) item.attachments.push({ title: d.attachment ? 'Attachment ' + d.attachment : 'Full Text PDF', mimeType: 'application/pdf', url: d.pdf });
	// the exhibits of an entry: each has its own page, which holds its PDF's address
	for (var i = 0; i < d.attachments.length; i++) {
		var a = d.attachments[i];
		try {
			var page = await requestDocument(a.url), link = page.querySelector(PDF_LINK);
			if (link) item.attachments.push({ title: 'Att. ' + a.number + (a.title ? ': ' + a.title : ''), mimeType: 'application/pdf', url: link.href });
			else Zotero.debug('CourtListener (legal): no PDF on the page of attachment ' + a.number);
		}
		catch (e) {
			Zotero.debug('CourtListener (legal): could not read attachment ' + a.number + ': ' + e);
		}
	}
	item.complete();
}
