/* ================================
   AUTHORIZATION GUARD
================================ */
(function guardProtectedPages() {
  var page = window.location.pathname.split('/').pop() || 'index.html';
  var publicPages = new Set(['index.html', 'reset-password.html', '']);
  if (publicPages.has(page)) return;
  // Open to everyone; signed-in members still get their usual menu.
  var openToAll = page === 'aig-pastwork.html';

  if (!openToAll) document.documentElement.style.visibility = 'hidden';

  import('./js/auth-client.js')
    .then(async function(auth) {
      if (openToAll && !(await auth.getVerifiedUser())) {
        var guestCenter = document.querySelector('.nav-center');
        if (guestCenter) guestCenter.innerHTML = '';
        var guestRight = document.querySelector('.nav-right');
        if (guestRight) guestRight.innerHTML = '<a href="index.html">Sign in</a>';
        var logo = document.querySelector('.navbar-logo');
        if (logo) logo.setAttribute('href', 'index.html');
        return;
      }
      var user = await auth.requireApprovedUser();
      if (!user) return;

      var memberships = await auth.getMyMemberships();
      var roles = memberships.map(function(item) { return item.role; });
      function has(role) { return roles.indexOf(role) !== -1; }

      // General members (outside the group) only get Home, Question Bank,
      // Study Guide, Videos, and their Profile.
      var currentRow = memberships.filter(function(item) { return item.semesters && item.semesters.is_active; })[0];
      // Inactive this semester (set by an Admin or President): treated like a General member, but keeps
      // their role label and Past Work.
      var generalOnly = (roles.length > 0 && roles.every(function(role) { return role === 'general'; })) ||
        !!(currentRow && currentRow.inactive);
      var MEMBER_PAGES = ['leaderboard.html', 'quiz-leaderboard.html', 'groups.html', 'quizzes.html', 'quiz.html',
        'grading.html', 'grade-quiz.html', 'quiz-release.html', 'quiz-admin.html', 'members.html', 'question-reports.html'];
      if (generalOnly && MEMBER_PAGES.indexOf(page) !== -1) {
        window.location.replace('home.html');
        return;
      }
      // Alumni (this semester's role, or their only role) see what analysts see, but have no
      // quizzes, group, or role pages.
      var alumni = currentRow ? currentRow.role === 'alumni' : (roles.length > 0 && roles.every(function(role) { return role === 'alumni'; }));
      var ALUMNI_BLOCKED = ['groups.html', 'quizzes.html', 'quiz.html', 'grading.html', 'grade-quiz.html', 'quiz-release.html',
        'quiz-admin.html', 'members.html', 'question-reports.html'];
      if (alumni && ALUMNI_BLOCKED.indexOf(page) !== -1) {
        window.location.replace('home.html');
        return;
      }

      document.documentElement.style.visibility = '';
      // Past Work goes by this semester's role only (same check the database uses), not past semesters.
      var pastWorkOk = (has('admin') || has('president') || has('senior') || has('vp') || has('associate') || has('analyst') || has('alumni'))
        ? auth.supabase.rpc('can_see_resources').then(function(r) { return r.data === true; }, function() { return false; })
        : Promise.resolve(false);
      import('./js/whats-new.js?v=4').then(function(m) { m.maybeShowWhatsNew(pastWorkOk); }).catch(function() {});
      var board = new URLSearchParams(window.location.search).get('board') === 'practice' ? 'practice' : 'quiz';

      // A nav item that shows its links underneath on hover (or tap on phones).
      function navMenu(label, links) {
        var isActive = links.some(function(link) { return link.active; });
        return '<div class="nav-menu">' +
          '<button type="button" class="nav-menu-trigger' + (isActive ? ' active' : '') + '" aria-haspopup="true" aria-expanded="false">' +
            label + '</button>' +
          '<div class="nav-menu-panel">' +
            links.map(function(link) {
              return '<a href="' + link.href + '"' + (link.active ? ' class="active"' : '') + '>' + link.label + '</a>';
            }).join('') +
          '</div>' +
        '</div>';
      }
      function link(href, label, active) {
        return { href: href, label: label, active: active === undefined ? page === href : active };
      }

      // Pages every member uses sit in the center, next to Question Bank.
      var navCenter = document.querySelector('.nav-center');
      if (navCenter && !generalOnly && !navCenter.querySelector('.nav-menu')) {
        navCenter.insertAdjacentHTML('beforeend', navMenu('Leaderboard', [
          link('leaderboard.html?board=quiz', 'Quiz Scores<small>Points from graded weekly quizzes</small>', page === 'leaderboard.html' && board === 'quiz'),
          link('leaderboard.html?board=practice', 'Study Time<small>Active time, streaks, and days active</small>', page === 'leaderboard.html' && board === 'practice')
        ]));
      }
      // Video Library: every approved account. AIG Past Work: everyone (members can open files, others preview).
      if (navCenter && !navCenter.querySelector('[href="videos.html"]')) {
        navCenter.insertAdjacentHTML('afterbegin',
          '<a href="videos.html"' + (page === 'videos.html' ? ' class="active"' : '') + '>Videos</a>');
        var vids = navCenter.querySelector('[href="videos.html"]');
        if (vids && !navCenter.querySelector('[href="aig-pastwork.html"]'))
          vids.insertAdjacentHTML('afterend', '<a href="aig-pastwork.html"' + (page === 'aig-pastwork.html' ? ' class="active"' : '') + '>Past Work</a>');
      }

      // Nav order: Past Work, Question Bank, Leaderboard, Study Guide, Videos.
      if (navCenter) {
        var NAV_ORDER = ['aig-pastwork.html', 'questionbank.html', 'leaderboard', 'studyguide.html', 'videos.html'];
        var navKey = function(el) {
          if (el.classList.contains('nav-menu')) return el.querySelector('[href^="leaderboard.html"]') ? 'leaderboard' : '';
          return (el.getAttribute('href') || '').split(/[?#]/)[0];
        };
        var navRank = function(el) { var i = NAV_ORDER.indexOf(navKey(el)); return i === -1 ? NAV_ORDER.length : i; };
        Array.prototype.slice.call(navCenter.children)
          .sort(function(a, b) { return navRank(a) - navRank(b); })
          .forEach(function(el) { navCenter.appendChild(el); });
      }

      // Interview Practice beta: admins only, loaded only on the Question Bank.
      if (page === 'questionbank.html') import('./js/interview.js?v=6').catch(function() {});

      var navRight = document.querySelector('.nav-right');
      if (!navRight) return;

      // Role-only pages sit under the member's role.
      var roleMenu = '';
      if (alumni || generalOnly) {
        roleMenu = '';
      } else if (has('admin')) {
        roleMenu = navMenu('Admin', [
          link('members.html', 'Members &amp; Groups'),
          link('quiz-admin.html', 'Manage Quizzes'),
          link('question-reports.html', 'Question Reports')
        ]);
      } else if (has('president')) {
        roleMenu = navMenu('President', [
          link('members.html', 'Groups'),
          link('quiz-release.html', 'Release Quizzes'),
          link('grading.html', 'Grade Quizzes')
        ]);
      } else if (has('senior')) {
        roleMenu = navMenu('Senior', [
          link('quiz-release.html', 'Release Quizzes'),
          link('grading.html', 'Grade Quizzes')
        ]);
      } else if (has('vp')) {
        roleMenu = navMenu('Vice President', [link('grading.html', 'Grade Quizzes')]);
      } else if (has('associate') || has('analyst')) {
        roleMenu = navMenu(has('associate') ? 'Associate' : 'Analyst', [link('quizzes.html', 'Weekly Quizzes')]);
      }

      navRight.classList.add('account-nav');
      navRight.innerHTML =
        roleMenu +
        (generalOnly || alumni
          ? navMenu('Account', [
            link('profile.html', 'My Profile'),
            link('bookmarks.html', 'My Bookmarks')
          ])
          : navMenu('Account', [
            link('profile.html', 'My Profile'),
            link('bookmarks.html', 'My Bookmarks'),
            link('groups.html', 'My Group')
          ])) +
        '<button type="button" class="nav-sign-out">Sign Out</button>';

      navRight.querySelector('.nav-sign-out').addEventListener('click', auth.signOut);

      var menus = document.querySelectorAll('.nav-menu');
      function closeAll(except) {
        menus.forEach(function(menu) {
          if (menu === except) return;
          menu.classList.remove('open');
          menu.querySelector('.nav-menu-trigger').setAttribute('aria-expanded', 'false');
        });
      }
      menus.forEach(function(menu) {
        var trigger = menu.querySelector('.nav-menu-trigger');
        trigger.addEventListener('click', function() {
          var open = !menu.classList.contains('open');
          closeAll(menu);
          menu.classList.toggle('open', open);
          trigger.setAttribute('aria-expanded', String(open));
        });
      });
      document.addEventListener('click', function(event) {
        if (!event.target.closest('.nav-menu')) closeAll();
      });
      document.addEventListener('keydown', function(event) {
        if (event.key === 'Escape') closeAll();
      });
    })
    .catch(function() {
      window.location.replace('index.html');
    });
})();

/* ================================
   ACTIVE NAV LINK
================================ */
(function setActiveNavLink() {
  var page = window.location.pathname.split('/').pop() || 'home.html';
  document.querySelectorAll('.nav-center a').forEach(function(link) {
    if (link.getAttribute('href') === page) link.classList.add('active');
  });
})();


/* ================================
   QUESTION BANK
================================ */
(function initQuestionBank() {
  if (!document.getElementById('flashcard-card')) return;
  loadQuestionBank()
    .then(function(loaded) { startQuestionBank(loaded.questions, loaded.fromDatabase); })
    .catch(function() {
      document.getElementById('card-question').textContent = 'Could not load questions. Please refresh the page.';
    });
})();

// Questions come from the database only (signed-in, approved members). There is no public copy.
// The database sends at most 1,000 rows per request, so all batches are requested at the same time.
// "Contributed" = added by a member; "New" = added by a member in the last 21 days.
function markLabels(q) {
  q.is_contributed = !!q.submitted_by;
  q.is_new = q.is_contributed && Date.now() - new Date(q.created_at).getTime() < 21 * 864e5;
  return q;
}

function loadQuestionBank() {
  var PAGE = 1000;
  // Answers are not loaded here: each one is fetched when it's revealed (see loadAnswer).
  var COLUMNS = 'id, question, topic, difficulty, type, firms, source, submitted_by, created_at';
  var CACHE_KEY = 'avine-qb-cache-v1';
  return import('./js/auth-client.js')
    .then(async function(auth) {
      // One tiny request says whether anything changed since this device last downloaded the bank.
      var version = null;
      try {
        var v = await auth.supabase.rpc('question_bank_version');
        if (!v.error && v.data) version = v.data;
      } catch (ignore) {}
      if (version) {
        try {
          var cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
          if (cached && cached.version === version && cached.questions && cached.questions.length) {
            cached.questions.forEach(markLabels);
            return { questions: cached.questions, fromDatabase: true };
          }
        } catch (ignore) {}
      }
      function page(from, withCount) {
        return auth.supabase.from('question_bank')
          .select(COLUMNS, withCount ? { count: 'exact' } : undefined)
          .eq('active', true).order('id').range(from, from + PAGE - 1);
      }
      // Interviews members attached to existing questions ("Same question"); fetched alongside.
      var sightingsPromise = auth.supabase.from('question_sightings')
        .select('question_id, firm, details, created_at').order('created_at').limit(PAGE)
        .then(function(r) { return r; }, function() { return { error: true }; });
      var first = await page(0, true);
      if (first.error) throw first.error;
      var total = first.count || first.data.length;
      var rest = [];
      for (var from = PAGE; from < total; from += PAGE) rest.push(page(from, false));
      var results = await Promise.all(rest);
      var questions = first.data;
      results.forEach(function(result) {
        if (result.error) throw result.error;
        questions = questions.concat(result.data);
      });
      if (!questions.length) throw new Error('The question bank database is empty.');
      var byId = {};
      questions.forEach(function(q) { markLabels(q); q.reported = q.source; q.sightings = []; byId[q.id] = q; });
      try {
        var seen = await sightingsPromise;
        var rows = seen.error ? [] : seen.data;
        for (var start = PAGE; rows.length === start; start += PAGE) {
          var more = await auth.supabase.from('question_sightings')
            .select('question_id, firm, details, created_at').order('created_at').range(start, start + PAGE - 1);
          if (more.error) break;
          rows = rows.concat(more.data);
        }
        rows.forEach(function(row) { if (byId[row.question_id]) byId[row.question_id].sightings.push(row); });
      } catch (ignore) {}
      if (version) {
        try { localStorage.setItem(CACHE_KEY, JSON.stringify({ version: version, questions: questions })); }
        catch (ignore) { try { localStorage.removeItem(CACHE_KEY); } catch (e) {} }
      }
      return { questions: questions, fromDatabase: true };
    });
}

function startQuestionBank(QUESTIONS, fromDatabase) {
  var filteredCards = [];
  var currentIndex  = 0;
  var viewMode      = 'single'; // 'single' | 'grid'

  // DOM refs
  var cardQuestion   = document.getElementById('card-question');
  var cardAnswerText = document.getElementById('card-answer-text');
  var cardReported   = document.getElementById('card-reported');
  var cardAiNote     = document.getElementById('card-ai-note');
  var cardAnswerSec  = document.getElementById('card-answer-section');
  var cardTopicBadge = document.getElementById('card-topic-badge');
  var cardNewBadge   = document.getElementById('card-new-badge');
  var cardBookmark   = document.getElementById('card-bookmark');
  var bookmarks      = new Set(); // ids of this member's bookmarked questions
  var cardContribBadge = document.getElementById('card-contrib-badge');
  var cardCounter    = document.getElementById('card-counter');
  var showAnswerBtn  = document.getElementById('show-answer-btn');
  var hideAnswerBtn  = document.getElementById('hide-answer-btn');
  var prevBtn        = document.getElementById('prev-btn');
  var nextBtn        = document.getElementById('next-btn');
  var flashcardNav   = document.getElementById('flashcard-nav');
  var noResults      = document.getElementById('no-results');
  var qbCount        = document.getElementById('qb-count');
  var filterType     = document.getElementById('filter-type');
  var filterTopic    = document.getElementById('filter-topic');
  var filterDiff     = document.getElementById('filter-difficulty');
  var filterRound    = document.getElementById('filter-round');
  var filterFirm     = document.getElementById('filter-firm');
  var resetBtn       = document.getElementById('btn-reset-filters');
  var viewToggle     = document.getElementById('view-mode-toggle');
  var gridContainer  = document.getElementById('grid-cards-container');

  // ---- Hide / show answer ----
  function hideAnswer() {
    if (reviewRatings) reviewRatings.hidden = true;
    cardAnswerSec.classList.remove('visible');
    showAnswerBtn.style.display = 'inline-block';
    hideAnswerBtn.style.display = 'none';
  }

  // Answers come one at a time from the database, which counts them (daily limit for members).
  var answerRequests = {};
  function loadAnswer(card) {
    if (card.answerLoaded) return Promise.resolve(card);
    if (!answerRequests[card.id]) {
      answerRequests[card.id] = import('./js/auth-client.js').then(async function(auth) {
        var result = await auth.supabase.rpc('get_question_answer', { target_question: card.id });
        if (result.error) throw result.error;
        var row = (result.data || [])[0] || {};
        card.answer = row.answer || '';
        card.answer_ai = !!row.answer_ai;
        card.answerLoaded = true;
        return card;
      }).finally(function() { delete answerRequests[card.id]; });
    }
    return answerRequests[card.id];
  }
  function answerError(error) {
    var text = (error && error.message) || '';
    return text.indexOf('DAILY_LIMIT') !== -1 ? text.replace(/^.*DAILY_LIMIT:\s*/, '') : 'Couldn\u2019t load the answer. Check your connection and try again.';
  }
  function fillCardAnswer(card) {
    cardAnswerText.textContent = card.answer || 'No answer provided for this question.';
    cardAiNote.hidden = !(card.answer_ai && card.answer);
  }

  function showAnswer() {
    if (reviewMode) showRatings();
    var card = filteredCards[currentIndex];
    if (card && !card.answerLoaded) {
      cardAnswerText.textContent = 'Loading\u2026';
      cardAiNote.hidden = true;
      loadAnswer(card).then(function() {
        if (filteredCards[currentIndex] === card) fillCardAnswer(card);
      }, function(error) {
        if (filteredCards[currentIndex] === card) cardAnswerText.textContent = answerError(error);
      });
    }
    cardAnswerSec.classList.add('visible');
    showAnswerBtn.style.display = 'none';
    hideAnswerBtn.style.display = 'inline-block';
  }

  // ---- Render card ----
  function renderCard() {
    // Always hide answer FIRST before updating text, so old answer never flashes
    hideAnswer();

    if (filteredCards.length === 0) {
      flashcardNav.style.display = 'none';
      noResults.style.display    = 'block';
      cardCounter.textContent    = '';
      qbCount.textContent        = '0 questions';
      return;
    }

    flashcardNav.style.display = 'flex';
    noResults.style.display    = 'none';

    var card = filteredCards[currentIndex];
    cardTopicBadge.textContent = card.topic || 'General';
    cardNewBadge.hidden        = !card.is_new;
    paintBookmark(card);
    cardContribBadge.hidden    = !card.is_contributed;
    cardQuestion.textContent   = card.question;
    if (card.answerLoaded) fillCardAnswer(card);
    else { cardAnswerText.textContent = ''; cardAiNote.hidden = true; }
    var source = sourceText(card);
    cardReported.textContent   = source ? 'Source: ' + source : '';
    cardReported.hidden        = !source;
    document.getElementById('card-sightings').hidden = true;
    cardCounter.textContent    = 'Card ' + (currentIndex + 1) + ' of ' + filteredCards.length;
    qbCount.textContent        = filteredCards.length.toLocaleString() + ' questions';

    // Badge color: warm tint for behavioral, neutral for technical
    if (card.type === 'behavioral') {
      cardTopicBadge.style.background = 'transparent';
      cardTopicBadge.style.color      = '#B8762A';
      cardTopicBadge.style.borderColor = '#D4C4A0';
    } else {
      cardTopicBadge.style.background = 'transparent';
      cardTopicBadge.style.color      = '#888888';
      cardTopicBadge.style.borderColor = '#DDD7CD';
    }
  }

  // "Asked in member interviews: Evercore (SA 2026, superday) · CIBC"
  function sightingLabel(row) {
    if (row.firm && row.details) return row.firm + ' (' + row.details + ')';
    return row.firm || row.details;
  }

  function renderSightings(card) {
    var source = sourceText(card);
    cardReported.textContent = source ? 'Source: ' + source : '';
    cardReported.hidden = !source;
  }

  // "Asked in 2 member interviews: Raymond James (SA 2028) | Houlihan Lokey (…) · 2 members" (card and grid view).
  function sightingsHtml(card) {
    var rows = card.sightings || [];
    if (!rows.length) return '';
    // Same firm + same notes from several members show once: "Houlihan Lokey (First round, SA 2028) · 2 members".
    var groups = [];
    var byKey = {};
    rows.forEach(function(row) {
      var key = (row.firm || '').toLowerCase() + '|' + (row.details || '').toLowerCase().replace(/\s+/g, ' ').trim();
      if (!byKey[key]) { byKey[key] = { label: sightingLabel(row), count: 0 }; groups.push(byKey[key]); }
      byKey[key].count++;
    });
    var labels = groups.map(function(g) { return g.label + (g.count > 1 ? ' \u00b7 ' + g.count + ' members' : ''); });
    var shown = labels.slice(0, 4).join(' | ') + (labels.length > 4 ? ' | +' + (labels.length - 4) + ' more' : '');
    return '<b>Asked in ' + rows.length + (rows.length === 1 ? ' member interview' : ' member interviews') + ':</b> ' + escHtml(shown);
  }

  // One "Source:" line: the original source plus every member interview, e.g.
  // "Wells Fargo interview | Raymond James (St. Petersburg, Healthcare Tech group, First round, SA 2028)".
  // The same firm + notes from several members show once, with "(2 members)".
  function sourceText(card) {
    var parts = [];
    var rows = card.sightings || [];
    // A member-added question's source is the adder's own interview, already in the list below.
    if (card.reported && !(card.is_contributed && rows.length)) parts.push(card.reported);
    var byKey = {};
    rows.forEach(function(row) {
      var key = (row.firm || '').toLowerCase() + '|' + (row.details || '').toLowerCase().replace(/\s+/g, ' ').trim();
      if (!byKey[key]) { byKey[key] = { label: sightingLabel(row), count: 0 }; parts.push(byKey[key]); }
      byKey[key].count++;
    });
    return parts.map(function(p) {
      return typeof p === 'string' ? p : p.label + (p.count > 1 ? ' (' + p.count + ' members)' : '');
    }).join(' | ');
  }

  // ---- Grid render ----
  function escHtml(s) {
    return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function renderGrid() {
    gridContainer.innerHTML = '';
    if (filteredCards.length === 0) {
      gridContainer.innerHTML = '<p class="no-results" style="padding:4rem 2.5rem;">No questions match the selected filters.</p>';
      qbCount.textContent = '0 questions';
      return;
    }
    qbCount.textContent = filteredCards.length.toLocaleString() + ' questions';

    filteredCards.forEach(function(card) {
      var isBehav   = card.type === 'behavioral';
      var tagColor  = isBehav ? '#B8762A' : '#888888';
      var tagBorder = isBehav ? '#D4C4A0' : '#DDD7CD';

      var el = document.createElement('div');
      el.className = 'gc-card';
      el.innerHTML =
        '<div class="gc-card-inner">' +
          '<div class="gc-card-front">' +
            (fromDatabase ? '<button type="button" class="qb-bookmark' + (bookmarks.has(card.id) ? ' on' : '') + '" data-bookmark="' + card.id + '" aria-pressed="' + bookmarks.has(card.id) + '" title="Bookmark"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z"/></svg></button>' : '') +
            '<div class="card-badges"><span class="gc-badge" style="color:' + tagColor + ';border-color:' + tagBorder + '">' + escHtml(card.topic || 'General') + '</span>' +
            (card.is_contributed ? '<span class="qb-contrib-badge">Contributed by member</span>' : '') +
            (card.is_new ? '<span class="qb-new-badge">New</span>' : '') + '</div>' +
            '<p class="gc-question">' + escHtml(card.question) + '</p>' +
            '<div class="gc-hint">Click to reveal answer</div>' +
          '</div>' +
          '<div class="gc-card-back">' +
            '<span class="gc-badge" style="color:' + tagColor + ';border-color:' + tagBorder + '">' + escHtml(card.topic || 'General') + '</span>' +
            '<p class="gc-answer-label">Answer</p>' +
            '<p class="gc-answer">' + (card.answerLoaded ? escHtml(card.answer || 'No answer provided.') : '') + '</p>' +
            '<p class="gc-ai-note"' + (card.answerLoaded && card.answer_ai && card.answer ? '' : ' hidden') + '>&#10024; AI-generated answer. If it\u2019s wrong, please report it.</p>' +
            (sourceText(card) ? '<p class="gc-reported">Source: ' + escHtml(sourceText(card)) + '</p>' : '') +
            (fromDatabase ? '<button type="button" class="gc-report" data-report="' + card.id + '">Report question</button>' : '') +
          '</div>' +
        '</div>';

      el.addEventListener('click', function(e) {
        var mark = e.target.closest('[data-bookmark]');
        if (mark) { e.stopPropagation(); toggleBookmark(Number(mark.dataset.bookmark)); return; }
        el.classList.toggle('flipped');
        var box = el.querySelector('.gc-answer');
        if (el.classList.contains('flipped') && card.answerLoaded && !box.textContent) {
          // answer arrived early (from hovering): just fill it in
          box.textContent = card.answer || 'No answer provided.';
          el.querySelector('.gc-ai-note').hidden = !(card.answer_ai && card.answer);
        } else if (el.classList.contains('flipped') && !card.answerLoaded) {
          var startH = el.offsetHeight;
          el.style.height = startH + 'px'; // hold the size while loading so the grid doesn't jump
          box.textContent = 'Loading\u2026';
          var settle = function() {
            // ease from the old height to the new one, then let the card size itself again
            el.style.height = 'auto';
            var endH = el.offsetHeight;
            el.style.height = startH + 'px';
            void el.offsetHeight;
            el.style.transition = 'height .28s ease';
            el.style.height = endH + 'px';
            setTimeout(function() { el.style.transition = ''; el.style.height = ''; }, 320);
          };
          loadAnswer(card).then(function() {
            box.textContent = card.answer || 'No answer provided.';
            el.querySelector('.gc-ai-note').hidden = !(card.answer_ai && card.answer);
            settle();
          }, function(error) { box.textContent = answerError(error); settle(); });
        }
      });
      // Resting the mouse on a card for half a second fetches its answer early, so the flip is instant.
      var hoverWait = null;
      el.addEventListener('pointerenter', function() {
        if (card.answerLoaded || !fromDatabase) return;
        hoverWait = setTimeout(function() { loadAnswer(card).catch(function() {}); }, 500);
      });
      el.addEventListener('pointerleave', function() { clearTimeout(hoverWait); });
      gridContainer.appendChild(el);
    });
  }

  // ---- Apply filters ----
  // HireVue questions are the ones whose interview notes mention HireVue.
  var HIREVUE = /hire\s*-?\s*vue/i;
  function hireVueCount(q) {
    var rows = q.sightings && q.sightings.length ? q.sightings : [{ details: q.source }];
    var hv = rows.filter(function(r) { return HIREVUE.test(r.details || ''); }).length;
    return { hirevue: hv, live: rows.length - hv };
  }
  function matchesRound(q, round) {
    if (round === 'all') return true;
    var c = hireVueCount(q);
    return round === 'hirevue' ? c.hirevue > 0 : c.live > 0;
  }
  // Add "HireVue" to the notes when that round is picked (and it isn't written already).
  function withRound(round, details) {
    details = (details || '').trim();
    if (round !== 'hirevue' || HIREVUE.test(details)) return details;
    return details ? 'HireVue, ' + details : 'HireVue';
  }

  function matchesFilters(q) {
    if (!matchesRound(q, filterRound.value)) return false;
    var type  = filterType.value;
    var topic = filterTopic.value;
    var diff  = filterDiff.value;
    var firm  = filterFirm.value;
    if (type  !== 'all' && q.type       !== type)  return false;
    if (topic !== 'all' && q.topic      !== topic) return false;
    if (diff  !== 'all' && q.difficulty !== diff)  return false;
    if (firm  !== 'all') {
      if (!q.firms || q.firms.indexOf(firm) === -1) return false;
    }
    return true;
  }

  function applyFilters() {
    filteredCards = QUESTIONS.filter(matchesFilters);

    // Shuffle on each new filter set
    for (var i = filteredCards.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = filteredCards[i];
      filteredCards[i] = filteredCards[j];
      filteredCards[j] = tmp;
    }

    currentIndex = 0;
    if (reviewMode) {
      renderReview();
    } else if (viewMode === 'grid') {
      renderGrid();
    } else {
      renderCard();
    }
  }

  // ---- Filter event listeners ----
  var BEHAVIORAL_TOPICS = new Set([
    'Background & Fit','Career Vision & Future','Conflict & Difficult Situations',
    'Strengths, Weaknesses & Feedback','Team & Leadership',
    'Work Ethic & Commitment','General Banking Knowledge'
  ]);

  filterType.addEventListener('change', function() {
    var type  = filterType.value;
    var topic = filterTopic.value;
    if (type === 'technical' && BEHAVIORAL_TOPICS.has(topic)) {
      filterTopic.value = 'all';
    }
    if (type === 'behavioral' && topic !== 'all' && !BEHAVIORAL_TOPICS.has(topic)) {
      filterTopic.value = 'all';
    }
    applyFilters();
  });

  filterTopic.addEventListener('change', applyFilters);
  filterDiff.addEventListener('change', applyFilters);
  filterRound.addEventListener('change', applyFilters);
  filterFirm.addEventListener('change', applyFilters);

  // ---- Reset button ----
  resetBtn.addEventListener('click', function() {
    filterType.value  = 'all';
    filterTopic.value = 'all';
    filterDiff.value  = 'all';
    filterRound.value = 'all';
    filterFirm.value  = 'all';
    applyFilters();
  });

  // ---- Navigation ----
  showAnswerBtn.addEventListener('click', showAnswer);
  // Resting on "Show Answer" starts fetching it, so it usually appears instantly on click.
  var answerHover = null;
  showAnswerBtn.addEventListener('pointerenter', function() {
    var card = filteredCards[currentIndex];
    if (!card || card.answerLoaded) return;
    answerHover = setTimeout(function() { loadAnswer(card).catch(function() {}); }, 250);
  });
  showAnswerBtn.addEventListener('pointerleave', function() { clearTimeout(answerHover); });
  // Read-only hooks for Interview Practice (js/interview.js, admin beta).
  window.avineQB = {
    current: function() { return filteredCards[currentIndex] || null; },
    loadAnswer: loadAnswer,
    topicLabel: function() { return cardTopicBadge ? cardTopicBadge.textContent.trim() : ''; }
  };
  hideAnswerBtn.addEventListener('click', hideAnswer);

  nextBtn.addEventListener('click', function() {
    if (!filteredCards.length) return;
    currentIndex = (currentIndex + 1) % filteredCards.length;
    renderCard();
  });

  prevBtn.addEventListener('click', function() {
    if (!filteredCards.length) return;
    currentIndex = (currentIndex - 1 + filteredCards.length) % filteredCards.length;
    renderCard();
  });

  // Swipe to navigate (single card mode)
  var touchStartX = 0;
  document.addEventListener('touchstart', function(e) {
    touchStartX = e.touches[0].clientX;
  }, { passive: true });
  document.addEventListener('touchend', function(e) {
    if (viewMode !== 'single' || reviewMode || !filteredCards.length) return;
    var dx = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(dx) < 50) return;
    if (dx < 0) {
      currentIndex = (currentIndex + 1) % filteredCards.length;
    } else {
      currentIndex = (currentIndex - 1 + filteredCards.length) % filteredCards.length;
    }
    renderCard();
  }, { passive: true });

  // Keyboard shortcuts: ← → to navigate, Space to toggle answer
  document.addEventListener('keydown', function(e) {
    if (e.target.tagName === 'SELECT') return; // don't hijack dropdown keyboard nav
    if (reportDialog.open || addDialog.open || sameDialog.open || importDialog.open || (e.target.closest && e.target.closest('input, textarea'))) return;
    if (reviewMode) {
      if (e.key === ' ') { e.preventDefault(); if (!cardAnswerSec.classList.contains('visible')) showAnswer(); }
      else if (/^[1-4]$/.test(e.key) && !reviewRatings.hidden) rateCard(Number(e.key));
      return;
    }
    if (e.key === 'ArrowRight') {
      if (!filteredCards.length) return;
      currentIndex = (currentIndex + 1) % filteredCards.length;
      renderCard();
    } else if (e.key === 'ArrowLeft') {
      if (!filteredCards.length) return;
      currentIndex = (currentIndex - 1 + filteredCards.length) % filteredCards.length;
      renderCard();
    } else if (e.key === ' ') {
      e.preventDefault();
      cardAnswerSec.classList.contains('visible') ? hideAnswer() : showAnswer();
    } else if ((e.key === 'b' || e.key === 'B') && !e.metaKey && !e.ctrlKey && !e.altKey && viewMode === 'single' && filteredCards.length) {
      toggleBookmark(filteredCards[currentIndex].id);
    }
  });

  // ---- Bookmarks (each member's own saved questions; listed on their Profile) ----
  function paintBookmark(card) {
    var on = !!card && bookmarks.has(card.id);
    cardBookmark.hidden = !fromDatabase || !card;
    cardBookmark.classList.toggle('on', on);
    cardBookmark.setAttribute('aria-pressed', String(on));
    cardBookmark.title = on ? 'Bookmarked. Click or press B to remove' : 'Bookmark (B)';
  }
  function paintGridBookmark(id) {
    var on = bookmarks.has(id);
    document.querySelectorAll('[data-bookmark="' + id + '"]').forEach(function(b) {
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
  }
  async function toggleBookmark(id) {
    if (!fromDatabase) return;
    var adding = !bookmarks.has(id);
    adding ? bookmarks.add(id) : bookmarks.delete(id);
    var current = filteredCards[currentIndex];
    if (current && current.id === id) paintBookmark(current);
    paintGridBookmark(id);
    showReportToast(adding ? 'Bookmarked. See Account \u2192 My Bookmarks.' : 'Bookmark removed.');
    try {
      var auth = await import('./js/auth-client.js');
      var result = adding
        ? await auth.supabase.from('question_bookmarks').insert({ question_id: id })
        : await auth.supabase.from('question_bookmarks').delete().eq('question_id', id);
      if (result.error && !(adding && result.error.code === '23505')) throw result.error;
    } catch (error) {
      adding ? bookmarks.delete(id) : bookmarks.add(id);
      if (current && current.id === id) paintBookmark(current);
      paintGridBookmark(id);
      showReportToast('Could not save the bookmark. Please try again.');
    }
  }
  cardBookmark.addEventListener('click', function() {
    if (filteredCards.length) toggleBookmark(filteredCards[currentIndex].id);
  });
  if (fromDatabase) {
    import('./js/auth-client.js').then(async function(auth) {
      var mine = await auth.supabase.from('question_bookmarks').select('question_id').limit(5000);
      if (mine.error) return;
      mine.data.forEach(function(row) { bookmarks.add(row.question_id); });
      if (filteredCards.length && viewMode === 'single') paintBookmark(filteredCards[currentIndex]);
      bookmarks.forEach(paintGridBookmark);
    });
  }

  // ---- View mode toggle ----
  viewToggle.addEventListener('change', function() {
    viewMode = this.checked ? 'grid' : 'single';
    if (viewMode === 'grid') {
      flashcardNav.style.display  = 'none';
      cardCounter.style.display   = 'none';
      noResults.style.display     = 'none';
      gridContainer.style.display = 'block';
      renderGrid();
    } else {
      gridContainer.style.display = 'none';
      cardCounter.style.display   = '';
      renderCard();
    }
  });

  // ---- Report a question ----
  var reportBtn     = document.getElementById('card-report-btn');
  // "If it's wrong, please report it" on AI-written answers: opens the report form set to "answer is wrong".
  document.getElementById('card-ai-report').addEventListener('click', function() {
    if (!filteredCards.length || !fromDatabase) return;
    openReport(filteredCards[currentIndex]);
    var wrong = reportForm.querySelector('input[name="reason"][value="wrong_answer"]');
    if (wrong) wrong.checked = true;
  });
  var reportDialog  = document.getElementById('report-dialog');
  var reportForm    = document.getElementById('report-form');
  var reportPreview = document.getElementById('report-question');
  var reportDetails = document.getElementById('report-details');
  var reportError   = document.getElementById('report-error');
  var reportSubmit  = document.getElementById('report-submit');
  var reportToast   = document.getElementById('report-toast');
  var reportCard    = null;

  // Reports need the questions to be in the database.
  reportBtn.hidden = !fromDatabase;

  function openReport(card) {
    reportCard = card;
    reportForm.reset();
    reportError.textContent = '';
    reportPreview.textContent = card.question;
    reportDialog.showModal();
  }

  function showReportToast(text) {
    reportToast.textContent = text;
    reportToast.classList.add('visible');
    clearTimeout(showReportToast.timer);
    showReportToast.timer = setTimeout(function() { reportToast.classList.remove('visible'); }, 3000);
  }

  reportBtn.addEventListener('click', function() {
    if (filteredCards.length) openReport(filteredCards[currentIndex]);
  });

  gridContainer.addEventListener('click', function(e) {
    var button = e.target.closest('[data-report]');
    if (!button) return;
    e.stopPropagation();
    var id = Number(button.dataset.report);
    openReport(filteredCards.find(function(card) { return card.id === id; }));
  }, true);

  document.getElementById('report-cancel').addEventListener('click', function() { reportDialog.close(); });
  reportForm.addEventListener('change', function() { reportError.textContent = ''; });

  reportForm.addEventListener('submit', async function(e) {
    e.preventDefault();
    var reason = reportForm.elements.reason.value;
    if (!reason) { reportError.textContent = 'Choose what is wrong with this question.'; return; }
    if (reason === 'other' && !reportDetails.value.trim()) { reportError.textContent = 'Please describe the problem.'; return; }
    reportSubmit.disabled = true;
    reportError.textContent = '';
    try {
      var auth = await import('./js/auth-client.js');
      var result = await auth.supabase.rpc('report_question', {
        target_question: reportCard.id,
        reason: reason,
        details: reportDetails.value
      });
      if (result.error) throw result.error;
      reportDialog.close();
      showReportToast('Thanks! An Admin will review this question.');
    } catch (error) {
      reportError.textContent = error.message || 'Could not send the report. Please try again.';
    } finally {
      reportSubmit.disabled = false;
    }
  });

  // ---- Filter options: include every topic and firm in the questions ----
  var NEW_OPTION = '__new__';

  function optionValues(select) {
    return Array.prototype.map.call(select.options, function(o) { return o.value; })
      .filter(function(v) { return v !== 'all'; });
  }

  function addMissingOptions(select, values) {
    var have = optionValues(select);
    values.filter(function(v, i) { return v && have.indexOf(v) === -1 && values.indexOf(v) === i; })
      .sort(function(a, b) { return a.localeCompare(b); })
      .forEach(function(v) { select.add(new Option(v, v)); });
  }

  function syncFilterOptions() {
    addMissingOptions(filterTopic, QUESTIONS.map(function(q) { return q.topic; }));
    addMissingOptions(filterFirm, [].concat.apply([], QUESTIONS.map(function(q) { return q.firms || []; })));
  }


  // ---- Type-to-search firm picker ----
  // Turns a long <select> into a search box with a themed list. The <select> stays (hidden) and
  // keeps the value, so the rest of the page reads and sets it as before.
  function makeSearchSelect(select, opts) {
    opts = opts || {};
    var proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    var wrap = document.createElement('div');
    wrap.className = 'ss' + (opts.compact ? ' ss-compact' : '') + (opts.menu ? ' ss-menu' : '');
    if (opts.width) wrap.style.width = opts.width;
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'ss-input';
    input.autocomplete = 'off';
    input.spellcheck = false;
    if (opts.menu) { input.readOnly = true; input.style.cursor = 'pointer'; }
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-autocomplete', 'list');
    if (select.id) { input.id = select.id + '-search'; var lab = document.querySelector('label[for="' + select.id + '"]'); if (lab) lab.htmlFor = input.id; }
    var clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'ss-clear';
    clear.setAttribute('aria-label', 'Clear');
    clear.innerHTML = '&times;';
    var list = document.createElement('ul');
    list.className = 'ss-list';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    wrap.appendChild(input); wrap.appendChild(clear); wrap.appendChild(list);
    select.insertAdjacentElement('afterend', wrap);
    select.hidden = true;
    select.tabIndex = -1;

    var items = [];
    var active = -1;
    var emptyValue = opts.emptyValue === undefined ? '' : opts.emptyValue;

    function labelOf(value) {
      var o = Array.prototype.find.call(select.options, function(o) { return o.value === value; });
      return o ? o.textContent : '';
    }
    function sync() {
      var v = proto.get.call(select);
      input.value = v === emptyValue && !opts.menu ? '' : labelOf(v);
      input.placeholder = opts.placeholder || labelOf(emptyValue) || 'Type to search…';
      wrap.classList.toggle('has-value', v !== emptyValue);
    }
    // Anything that sets select.value (Reset, "start from my filters") updates the box too.
    Object.defineProperty(select, 'value', {
      configurable: true,
      get: function() { return proto.get.call(select); },
      set: function(v) { proto.set.call(select, v); sync(); }
    });
    select.focus = function() { input.focus(); };

    // Nicknames people type that initials don't catch.
    var ALIASES = { bofa: 'bank of america', baml: 'bank of america', boa: 'bank of america', chase: 'j.p. morgan', jp: 'j.p. morgan',
      pwp: 'perella weinberg', gugg: 'guggenheim', mc: 'moelis', ms: 'morgan stanley', gs: 'goldman sachs', hl: 'houlihan lokey' };
    function score(label, q) {
      var l = label.toLowerCase();
      if (!q) return 1;
      var alias = ALIASES[q.replace(/[\s.&]/g, '')];
      if (alias && l.indexOf(alias) === 0) return 3;
      if (l.indexOf(q) === 0) return 3;
      if (l.split(/[\s.&\-\/]+/).some(function(w) { return w.indexOf(q) === 0; })) return 2;
      // initials: "jpm" -> J.P. Morgan, "bofa" -> Bank of America
      var initials = l.split(/[\s.&\-\/]+/).filter(Boolean).map(function(w) { return w[0]; }).join('');
      if (initials.indexOf(q.replace(/[\s.]/g, '')) === 0) return 2;
      return l.indexOf(q) >= 0 ? 1 : 0;
    }
    function highlight(label, q) {
      var i = q ? label.toLowerCase().indexOf(q) : -1;
      if (i < 0) return escHtml(label);
      return escHtml(label.slice(0, i)) + '<mark>' + escHtml(label.slice(i, i + q.length)) + '</mark>' + escHtml(label.slice(i + q.length));
    }
    function render() {
      var q = input.value.trim().toLowerCase();
      if (opts.menu || input.value === labelOf(proto.get.call(select))) q = '';
      var counts = opts.counts ? opts.counts() : null;
      var fixed = [], firms = [];
      var hasGroups = !!select.querySelector('optgroup');
      Array.prototype.forEach.call(select.options, function(o) {
        if (o.value === emptyValue || o.value === NEW_OPTION) { fixed.push(o); return; }
        var s = score(o.textContent, q);
        var group = !hasGroups ? '' : o.parentNode.tagName === 'OPTGROUP' ? o.parentNode.label.replace(/[\u2500\-]/g, '').trim() : (opts.firstGroup || 'Other');
        if (s) firms.push({ o: o, s: s, n: counts ? (counts[o.value] || 0) : 0, g: group, at: firms.length });
      });
      // Menus keep the page's order; search results put the best match first.
      if (!opts.menu) firms.sort(function(a, b) { return b.s - a.s || b.n - a.n || a.o.textContent.localeCompare(b.o.textContent); });
      if (hasGroups) {
        var order = [];
        firms.forEach(function(f) { if (order.indexOf(f.g) < 0) order.push(f.g); });
        firms.sort(function(a, b) { return order.indexOf(a.g) - order.indexOf(b.g) || (opts.menu || !q ? a.at - b.at : 0); });
      }
      var shown = firms.slice(0, q ? 50 : 200);
      items = [];
      var html = '';
      fixed.filter(function(o) { return o.value === emptyValue && !q; }).forEach(function(o) {
        items.push(o.value); html += '<li role="option" class="ss-item ss-muted" data-i="' + (items.length - 1) + '">' + escHtml(o.textContent) + '</li>';
      });
      var lastGroup = null;
      shown.forEach(function(f) {
        if (hasGroups && f.g !== lastGroup) { html += '<li class="ss-group">' + escHtml(f.g) + '</li>'; lastGroup = f.g; }
        items.push(f.o.value);
        html += '<li role="option" class="ss-item" data-i="' + (items.length - 1) + '"><span>' + highlight(f.o.textContent, q) + '</span>' +
          (counts && f.n ? '<small>' + f.n + '</small>' : '') + '</li>';
      });
      if (!shown.length && q) html += '<li class="ss-empty">No firm matches “' + escHtml(input.value.trim()) + '”</li>';
      var exact = firms.some(function(f) { return f.o.textContent.toLowerCase() === q; });
      fixed.filter(function(o) { return o.value === NEW_OPTION; }).forEach(function(o) {
        items.push(o.value);
        html += '<li role="option" class="ss-item ss-new" data-i="' + (items.length - 1) + '">' +
          (q && !exact ? '+ Add \u201c' + escHtml(input.value.trim()) + '\u201d as a new firm' : escHtml(o.textContent)) + '</li>';
      });
      list.innerHTML = html;
      active = q && items.length ? (items[0] === emptyValue && items.length > 1 ? 1 : 0) : items.indexOf(proto.get.call(select));
      var current = proto.get.call(select);
      Array.prototype.forEach.call(list.querySelectorAll('.ss-item'), function(li) {
        li.classList.toggle('selected', items[Number(li.dataset.i)] === current);
      });
      paint();
    }
    function paint() {
      Array.prototype.forEach.call(list.querySelectorAll('.ss-item'), function(li) {
        var on = Number(li.dataset.i) === active;
        li.classList.toggle('active', on);
        if (on) li.scrollIntoView({ block: 'nearest' });
      });
    }
    // Placed on the screen (not inside the filter bar) so a scrolling bar can't cut it off.
    function place() {
      var r = input.getBoundingClientRect();
      list.style.position = 'fixed';
      list.style.top = (r.bottom + 6) + 'px';
      list.style.minWidth = r.width + 'px';
      list.style.left = Math.max(8, Math.min(r.left, window.innerWidth - list.offsetWidth - 8)) + 'px';
      list.style.maxHeight = Math.max(160, Math.min(300, window.innerHeight - r.bottom - 20)) + 'px';
    }
    function open() { if (!list.hidden) return; list.hidden = false; input.setAttribute('aria-expanded', 'true'); render(); place(); }
    window.addEventListener('scroll', function(e) { if (!list.hidden && !list.contains(e.target)) close(); }, true);
    window.addEventListener('resize', function() { if (!list.hidden) close(); });
    function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); sync(); }
    function pick(value) {
      var typed = input.value.trim();
      proto.set.call(select, value);
      close();
      select.dispatchEvent(new Event('change', { bubbles: true }));
      if (opts.compact && value !== NEW_OPTION) input.blur();
      if (value === NEW_OPTION) {
        var other = select.parentNode.querySelector('.new-name') || document.getElementById(select.id.replace('-firm', '-new-firm'));
        if (other && !other.hidden) {
          if (typed && !other.value && typed !== labelOf(NEW_OPTION)) other.value = typed;
          other.focus();
        }
      }
    }

    input.addEventListener('focus', function() { if (!opts.menu) input.select(); open(); });
    input.addEventListener('click', function() { if (opts.menu && !list.hidden && document.activeElement === input && input.dataset.justFocused !== '1') close(); else open(); input.dataset.justFocused = ''; });
    input.addEventListener('mousedown', function() { if (document.activeElement !== input) input.dataset.justFocused = '1'; });
    input.addEventListener('input', function() { list.hidden = false; input.setAttribute('aria-expanded', 'true'); render(); place(); });
    input.addEventListener('keydown', function(e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); open();
        if (items.length) active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        paint();
      } else if (e.key === 'Enter') {
        if (!list.hidden && active >= 0) { e.preventDefault(); pick(items[active]); }
      } else if (e.key === 'Escape') {
        if (!list.hidden) { e.preventDefault(); e.stopPropagation(); close(); }
      } else if (e.key === 'Tab') {
        close();
      }
    });
    input.addEventListener('blur', function() { setTimeout(function() { if (!wrap.contains(document.activeElement)) close(); }, 120); });
    list.addEventListener('mousedown', function(e) { e.preventDefault(); });
    list.addEventListener('click', function(e) {
      var li = e.target.closest('.ss-item');
      if (li) pick(items[Number(li.dataset.i)]);
    });
    clear.addEventListener('mousedown', function(e) { e.preventDefault(); });
    clear.addEventListener('click', function() { pick(emptyValue); input.focus(); });
    if (opts.menu) clear.remove();
    sync();
    return { sync: sync };
  }

  function topicCounts() {
    var counts = {};
    QUESTIONS.forEach(function(q) { counts[q.topic] = (counts[q.topic] || 0) + 1; });
    return counts;
  }

  function firmCounts() {
    var counts = {};
    QUESTIONS.forEach(function(q) { (q.firms || []).forEach(function(f) { counts[f] = (counts[f] || 0) + 1; }); });
    return counts;
  }

  // ---- Add a question ----
  var addBtn    = document.getElementById('add-question-btn');
  var addDialog = document.getElementById('add-dialog');
  var addForm   = document.getElementById('add-form');
  var addTopic  = document.getElementById('add-topic');
  var addFirm   = document.getElementById('add-firm');
  var addError  = document.getElementById('add-error');
  var addSubmit = document.getElementById('add-submit');

  // Adding needs the questions to be in the database.
  addBtn.hidden = !fromDatabase;

  function fillSelect(select, first, values, newLabel) {
    select.innerHTML = '';
    if (first) select.add(new Option(first.label, first.value));
    values.forEach(function(v) { select.add(new Option(v, v)); });
    select.add(new Option(newLabel, NEW_OPTION));
    select.value = select.value; // refresh the search box
  }

  function toggleNewName(select) {
    var input = select.parentNode.querySelector('.new-name');
    input.hidden = select.value !== NEW_OPTION;
    if (!input.hidden) input.focus();
  }

  addBtn.addEventListener('click', function() {
    addForm.reset();
    delete addForm.dataset.confirmedNew;
    addError.textContent = '';
    aiNote.hidden = true;
    addForm.dataset.aiAnswer = '';
    similarBox.hidden = true;
    similarShown = [];
    // Start from the filters the member is looking at.
    if (filterType.value !== 'all') addForm.elements.type.value = filterType.value;
    if (filterDiff.value !== 'all') addForm.elements.difficulty.value = filterDiff.value;
    if (filterRound.value !== 'all') addForm.elements.round.value = filterRound.value;
    fillSelect(addTopic, null, optionValues(filterTopic), '+ Add a new topic…');
    fillSelect(addFirm, { label: 'Not from a specific firm', value: '' },
      optionValues(filterFirm).filter(function(v) { return v !== 'Unspecified'; }), '+ Add a new firm…');
    if (filterTopic.value !== 'all') addTopic.value = filterTopic.value;
    if (filterFirm.value !== 'all' && filterFirm.value !== 'Unspecified') addFirm.value = filterFirm.value;
    toggleNewName(addTopic);
    toggleNewName(addFirm);
    addDialog.showModal();
  });


  // ---- "Already in the Question Bank?" suggestions ----
  var similarBox  = document.getElementById('similar-box');
  var similarList = document.getElementById('similar-list');
  var findSimilar = null;
  var similarTimer = null;
  var similarShown = [];

  function refreshSimilar() {
    var text = addForm.elements.question.value.trim();
    if (text.length < 8) { similarBox.hidden = true; return; }
    var run = function() {
      renderSimilar(findSimilar(text, 3, 0.3));
    };
    if (findSimilar) return run();
    import('./js/similar.js').then(function(lib) {
      findSimilar = lib.buildIndex(QUESTIONS);
      run();
    }).catch(function() { similarBox.hidden = true; });
  }

  function renderSimilar(list) {
    similarShown = list;
    similarBox.hidden = !similarShown.length;
    similarList.innerHTML = similarShown.map(function(match, i) {
      var q = match.question;
      var firms = (q.firms || []).filter(function(f) { return f && f !== 'Unspecified'; });
      return '<li><p class="similar-q">' + escHtml(q.question) + '</p>' +
        '<span class="similar-meta">' + (match.meaning || match.score >= 0.65 ? '<span class="similar-match">Very similar</span> · ' : '') +
          escHtml(q.topic || 'General') + (firms.length ? ' · Reported at ' + escHtml(firms.slice(0, 3).join(', ')) + (firms.length > 3 ? ' +' + (firms.length - 3) : '') : '') + '</span>' +
        '<button type="button" class="same-btn" data-similar="' + i + '">Same question</button></li>';
    }).join('');
  }

  // Before saving: check by meaning (Supabase's built-in model, free), which catches
  // rewordings the word match misses ("Why banking?" vs "What draws you to IB?").
  async function meaningMatches(text) {
    try {
      var auth = await import('./js/auth-client.js');
      var call = auth.supabase.functions.invoke('similar-questions', { body: { text: text, count: 3 } });
      var timeout = new Promise(function(resolve) { setTimeout(function() { resolve(null); }, 8000); });
      var result = await Promise.race([call, timeout]);
      if (!result || result.error || !result.data || !result.data.matches) return [];
      var byId = {};
      QUESTIONS.forEach(function(q) { byId[q.id] = q; });
      return result.data.matches
        .filter(function(m) { return byId[m.id]; })
        .map(function(m) { return { question: byId[m.id], score: m.score, meaning: true }; });
    } catch (e) { return []; }
  }

  addForm.elements.question.addEventListener('input', function() {
    clearTimeout(similarTimer);
    similarTimer = setTimeout(refreshSimilar, 250);
  });

  // "Same question": confirm the firm and interview notes before tagging.
  var sameDialog  = document.getElementById('same-dialog');
  var sameForm    = document.getElementById('same-form');
  var sameFirm    = document.getElementById('same-firm');
  var sameNewFirm = document.getElementById('same-new-firm');
  var sameDetails = document.getElementById('same-details');
  var sameError   = document.getElementById('same-error');
  var sameSubmit  = document.getElementById('same-submit');
  var sameTarget  = null;
  makeSearchSelect(filterType, { emptyValue: 'all', menu: true, compact: true, width: '150px' });
  makeSearchSelect(filterTopic, { emptyValue: 'all', placeholder: 'All topics', compact: true, width: '240px', firstGroup: 'Technical', counts: topicCounts });
  makeSearchSelect(filterDiff, { emptyValue: 'all', menu: true, compact: true, width: '140px' });
  makeSearchSelect(filterRound, { emptyValue: 'all', menu: true, compact: true, width: '140px' });
  makeSearchSelect(filterFirm, { emptyValue: 'all', placeholder: 'All firms', counts: firmCounts, compact: true });
  makeSearchSelect(addFirm, { placeholder: 'Type a firm, or leave blank' });
  makeSearchSelect(sameFirm, { placeholder: 'Type a firm…' });

  function firmChoices() {
    return optionValues(filterFirm).filter(function(v) { return v !== 'Unspecified'; });
  }

  // Tag an existing question with an interview, then update this page without reloading.
  async function tagExisting(q, firm, details) {
    var auth = await import('./js/auth-client.js');
    var result = await auth.supabase.rpc('add_question_sighting', { target_question: q.id, firm: firm, details: details });
    if (result.error) throw result.error;
    var saved = await auth.supabase.from('question_bank').select('firms').eq('id', q.id).maybeSingle();
    if (saved.data) q.firms = saved.data.firms;
    var savedFirm = firm ? ((q.firms || []).find(function(x) { return x.toLowerCase() === firm.toLowerCase(); }) || firm) : null;
    q.sightings = (q.sightings || []).concat([{ question_id: q.id, firm: savedFirm, details: details || null, created_at: new Date().toISOString() }]);
    syncFilterOptions();
    if (!reviewMode && viewMode === 'single' && filteredCards[currentIndex] === q) renderSightings(q);
    if (!reviewMode && viewMode === 'grid') renderGrid();
  }

  similarList.addEventListener('click', function(e) {
    var btn = e.target.closest('[data-similar]');
    if (!btn) return;
    var match = similarShown[Number(btn.dataset.similar)];
    if (!match) return;
    sameTarget = match.question;
    document.getElementById('same-question').textContent = sameTarget.question;
    // Start from what they already typed in the Add form.
    var f = addForm.elements;
    fillSelect(sameFirm, { label: 'Choose a firm…', value: '' }, firmChoices(), '+ Add a new firm…');
    sameNewFirm.value = '';
    if (f.firm.value === NEW_OPTION) { sameFirm.value = NEW_OPTION; sameNewFirm.value = f.newFirm.value.trim(); }
    else sameFirm.value = f.firm.value;
    sameNewFirm.hidden = sameFirm.value !== NEW_OPTION;
    sameDetails.value = f.details.value.trim();
    document.getElementById('same-round').value = f.round.value;
    sameError.textContent = '';
    sameSubmit.disabled = false;
    sameDialog.showModal();
    (sameFirm.value ? sameDetails : sameFirm).focus();
  });

  sameFirm.addEventListener('change', function() {
    sameNewFirm.hidden = sameFirm.value !== NEW_OPTION;
    if (!sameNewFirm.hidden) sameNewFirm.focus();
  });
  sameForm.addEventListener('input', function() { sameError.textContent = ''; });
  document.getElementById('same-back').addEventListener('click', function() { sameDialog.close(); });

  sameForm.addEventListener('submit', async function(e) {
    e.preventDefault();
    if (!sameTarget) return;
    var firm = sameFirm.value === NEW_OPTION ? sameNewFirm.value.trim() : sameFirm.value;
    var details = withRound(document.getElementById('same-round').value, sameDetails.value);
    if (sameFirm.value === NEW_OPTION && !firm) { sameError.textContent = 'Type the new firm name.'; sameNewFirm.focus(); return; }
    if (!firm && !details) { sameError.textContent = 'Choose the firm or add notes on the interview.'; sameFirm.focus(); return; }
    sameSubmit.disabled = true;
    try {
      await tagExisting(sameTarget, firm, details);
      sameDialog.close();
      addDialog.close();
      showReportToast('Thanks! Your interview was added to the existing question.');
    } catch (error) {
      sameSubmit.disabled = false;
      sameError.textContent = error.message || 'Could not save that. Please try again.';
    }
  });

  // Questions other members added after this page loaded: fetch them right before saving,
  // so two people reporting the same question at the same time don't create two cards.
  async function fetchJustAdded() {
    var auth = await import('./js/auth-client.js');
    var maxId = QUESTIONS.reduce(function(m, q) { return Math.max(m, q.id || 0); }, 0);
    var result = await auth.supabase.from('question_bank')
      .select('id, question, topic, difficulty, type, firms, source, submitted_by, created_at')
      .eq('active', true).gt('id', maxId).order('id').limit(200);
    if (result.error || !result.data.length) return [];
    result.data.forEach(function(q) {
      markLabels(q);
      q.reported = q.source;
      q.sightings = (q.firms && q.firms[0]) || q.source
        ? [{ question_id: q.id, firm: (q.firms && q.firms[0]) || null, details: q.source || null, created_at: new Date().toISOString() }] : [];
      QUESTIONS.push(q);
    });
    findSimilar = null;
    syncFilterOptions();
    return result.data;
  }

  // Best match among just-added questions (or null).
  async function justAddedMatch(fresh, text) {
    if (!fresh.length) return null;
    var lib = await import('./js/similar.js');
    var hit = lib.buildIndex(fresh)(text, 1, 0.5)[0];
    return hit || null;
  }

  // Read a newly added question back (saved spelling of topic and firm) and put it on this page.
  async function showSavedQuestion(id) {
    var auth = await import('./js/auth-client.js');
    var saved = await auth.supabase.from('question_bank')
      .select('id, question, topic, difficulty, type, firms, source, submitted_by, created_at').eq('id', id).maybeSingle();
    if (!saved.data) return;
    markLabels(saved.data);
    saved.data.reported = saved.data.source;
    // The database counts the person who added it as its first interview.
    saved.data.sightings = (saved.data.firms && saved.data.firms[0]) || saved.data.source
      ? [{ question_id: saved.data.id, firm: (saved.data.firms && saved.data.firms[0]) || null, details: saved.data.source || null, created_at: new Date().toISOString() }]
      : [];
    QUESTIONS.push(saved.data);
    findSimilar = null; // include it in future suggestions
    syncFilterOptions();
    // Add it to the end of the current deck without reshuffling.
    if (reviewMode) {
      reviewPool = QUESTIONS.filter(matchesFilters);
      updateReviewStats();
    } else if (matchesFilters(saved.data)) {
      filteredCards.push(saved.data);
      if (viewMode === 'grid') { renderGrid(); }
      else if (filteredCards.length === 1) { currentIndex = 0; renderCard(); }
      else {
        qbCount.textContent     = filteredCards.length.toLocaleString() + ' questions';
        cardCounter.textContent = 'Card ' + (currentIndex + 1) + ' of ' + filteredCards.length;
      }
    }
  }

  // ---- AI-drafted answer ----
  var aiBtn  = document.getElementById('ai-answer-btn');
  var aiNote = document.getElementById('ai-note');

  aiBtn.addEventListener('click', async function() {
    var f = addForm.elements;
    if (f.question.value.trim().length < 10) { addError.textContent = 'Write out the full question first.'; return; }
    if (f.answer.value.trim() && !confirm('Replace your answer with an AI draft?')) return;
    aiBtn.disabled = true;
    aiBtn.textContent = 'Generating…';
    addError.textContent = '';
    try {
      var auth = await import('./js/auth-client.js');
      var result = await auth.supabase.functions.invoke('suggest-answer', {
        body: {
          question: f.question.value,
          topic: f.topic.value === NEW_OPTION ? f.newTopic.value : f.topic.value,
          type: f.type.value
        }
      });
      if (result.error) {
        var detail = await (result.error.context && result.error.context.json ? result.error.context.json().catch(function() { return null; }) : null);
        throw new Error((detail && detail.error) || result.error.message);
      }
      f.answer.value = result.data.answer;
      addForm.dataset.aiAnswer = '1';
      aiNote.hidden = false;
    } catch (error) {
      addError.textContent = error.message || 'Could not generate an answer. Please try again.';
    } finally {
      aiBtn.disabled = false;
      aiBtn.innerHTML = '&#10024; AI generate';
    }
  });

  addTopic.addEventListener('change', function() { toggleNewName(addTopic); });
  addFirm.addEventListener('change', function() { toggleNewName(addFirm); });
  addForm.addEventListener('input', function() { addError.textContent = ''; });
  document.getElementById('add-cancel').addEventListener('click', function() { addDialog.close(); });

  addForm.addEventListener('submit', async function(e) {
    e.preventDefault();
    var f = addForm.elements;
    var topic = f.topic.value === NEW_OPTION ? f.newTopic.value.trim() : f.topic.value;
    var firm  = f.firm.value === NEW_OPTION ? f.newFirm.value.trim() : f.firm.value;
    if (f.question.value.trim().length < 10) { addError.textContent = 'Write out the full question.'; return; }
    if (!topic) { addError.textContent = 'Type a name for the new topic.'; return; }
    if (f.firm.value === NEW_OPTION && !firm) { addError.textContent = 'Type a name for the new firm.'; return; }
    addSubmit.disabled = true;
    try {
      if (addForm.dataset.confirmedNew !== f.question.value) {
        var fresh = await fetchJustAdded();
        var hit = await justAddedMatch(fresh, f.question.value);
        if (hit) {
          addForm.dataset.confirmedNew = f.question.value;
          refreshSimilar();
          addError.textContent = 'Someone just added a question like this (shown under Question). If it\u2019s the same, click Same question. If not, click Add question again.';
          return;
        }
        addSubmit.textContent = 'Checking\u2026';
        var shownIds = similarShown.map(function(m) { return m.question.id; });
        var byMeaning = (await meaningMatches(f.question.value)).filter(function(m) { return shownIds.indexOf(m.question.id) === -1; });
        if (byMeaning.length) {
          addForm.dataset.confirmedNew = f.question.value;
          renderSimilar(byMeaning.concat(similarShown).slice(0, 4));
          addError.textContent = 'This looks like a question already in the bank (shown under Question). If it\u2019s the same, click Same question. If not, click Add question again.';
          return;
        }
      }
      var auth = await import('./js/auth-client.js');
      var result = await auth.supabase.rpc('submit_question', {
        question: f.question.value, answer: f.answer.value, topic: topic,
        difficulty: f.difficulty.value, type: f.type.value, firm: firm, details: withRound(f.round.value, f.details.value),
        answer_is_ai: addForm.dataset.aiAnswer === '1' && !!f.answer.value.trim()
      });
      if (result.error) throw result.error;
      await showSavedQuestion(result.data);
      addDialog.close();
      showReportToast('Question added to the Question Bank.');
    } catch (error) {
      addError.textContent = error.message || 'Could not add the question. Please try again.';
    } finally {
      addSubmit.disabled = false;
      addSubmit.textContent = 'Add question';
    }
  });


  // ---- Review mode (Anki-style spaced repetition, Admin-only beta) ----
  var NEW_PER_DAY      = 20;    // like Anki: at most 20 brand-new cards a day
  var LEARN_AHEAD_MS   = 20 * 60 * 1000;
  var reviewToggleGrp  = document.getElementById('review-toggle-group');
  var reviewToggle     = document.getElementById('review-mode-toggle');
  var gridToggleGrp    = document.getElementById('grid-toggle-group');
  var reviewStats      = document.getElementById('review-stats');
  var reviewDone       = document.getElementById('review-done');
  var reviewDoneText   = document.getElementById('review-done-text');
  var reviewRatings    = document.getElementById('review-ratings');
  var cardNavRow       = document.getElementById('card-nav-row');
  var reviewMode   = false;
  var fsrsLib      = null;
  var reviewUserId = null;
  var progress     = {};     // question id -> saved progress
  var reviewPool   = [];     // questions matching the filters, shuffled
  var reviewCard   = null;

  if (fromDatabase) {
    import('./js/auth-client.js').then(function(auth) { return auth.getMyMemberships(); }).then(function(memberships) {
      reviewToggleGrp.hidden = !memberships.some(function(item) { return item.role === 'admin'; });
    }).catch(function() {});
  }

  async function loadProgress() {
    var auth = await import('./js/auth-client.js');
    fsrsLib = await import('./js/fsrs.js');
    var who = await auth.supabase.auth.getUser();
    reviewUserId = who.data && who.data.user && who.data.user.id;
    progress = {};
    for (var from = 0; ; from += 1000) {
      var page = await auth.supabase.from('question_progress').select('*').order('question_id').range(from, from + 999);
      if (page.error) throw page.error;
      page.data.forEach(function(row) { progress[row.question_id] = row; });
      if (page.data.length < 1000) break;
    }
  }

  function startOfToday() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }

  function reviewCounts(now) {
    var today = startOfToday();
    var startedToday = 0;
    Object.keys(progress).forEach(function(id) {
      if (new Date(progress[id].first_review) >= today) startedToday++;
    });
    var due = [], learningSoon = [], fresh = [], learning = 0, nextDue = null;
    reviewPool.forEach(function(q) {
      var p = progress[q.id];
      if (!p) { fresh.push(q); return; }
      var when = new Date(p.due);
      if (p.state === 1 || p.state === 3) learning++;
      if (when <= now) due.push(q);
      else {
        if ((p.state === 1 || p.state === 3) && when - now <= LEARN_AHEAD_MS) learningSoon.push(q);
        if (!nextDue || when < nextDue) nextDue = when;
      }
    });
    var byDue = function(a, b) { return new Date(progress[a.id].due) - new Date(progress[b.id].due); };
    due.sort(byDue);
    learningSoon.sort(byDue);
    var newLeft = Math.min(fresh.length, Math.max(0, NEW_PER_DAY - startedToday));
    return { due: due, learningSoon: learningSoon, fresh: fresh, newLeft: newLeft, learning: learning, nextDue: nextDue };
  }

  function updateReviewStats() {
    var c = reviewCounts(new Date());
    document.getElementById('review-due').textContent      = c.due.length.toLocaleString();
    document.getElementById('review-new').textContent      = c.newLeft.toLocaleString();
    document.getElementById('review-learning').textContent = c.learning.toLocaleString();
    var studied = reviewPool.filter(function(q) { return progress[q.id]; }).length;
    qbCount.textContent = reviewPool.length.toLocaleString() + ' questions · ' + studied.toLocaleString() + ' studied';
    return c;
  }

  function renderReview() {
    // Shuffled once per filter change, so new cards come in a random but steady order.
    reviewPool = QUESTIONS.filter(matchesFilters);
    for (var i = reviewPool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = reviewPool[i]; reviewPool[i] = reviewPool[j]; reviewPool[j] = tmp;
    }
    showNextReview();
  }

  function showNextReview() {
    var c = updateReviewStats();
    // Due cards first, then today's new cards, then learning cards coming up within 20 minutes.
    reviewCard = c.due[0] || (c.newLeft > 0 ? c.fresh[0] : null) || c.learningSoon[0] || null;
    noResults.style.display = 'none';
    if (!reviewCard) {
      flashcardNav.style.display = 'none';
      reviewDone.hidden = false;
      if (!reviewPool.length) reviewDoneText.textContent = 'No questions match these filters.';
      else if (c.nextDue) reviewDoneText.textContent = 'Next card is due in ' + fsrsLib.formatWait(c.nextDue) + ' (' +
        c.nextDue.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ').' +
        (c.fresh.length && !c.newLeft ? ' You’ve started ' + NEW_PER_DAY + ' new cards today; more tomorrow.' : '');
      else reviewDoneText.textContent = c.fresh.length ? 'You’ve started ' + NEW_PER_DAY + ' new cards today. Come back tomorrow for more.' : 'You’ve studied every card here.';
      return;
    }
    reviewDone.hidden = true;
    filteredCards = [reviewCard];
    currentIndex = 0;
    renderCard();
    qbCount.textContent = reviewPool.length.toLocaleString() + ' questions · ' +
      reviewPool.filter(function(q) { return progress[q.id]; }).length.toLocaleString() + ' studied';
    cardCounter.textContent = progress[reviewCard.id] ? '' : 'New card';
  }

  function showRatings() {
    if (!reviewCard) return;
    var now = new Date();
    var options = fsrsLib.schedule(progress[reviewCard.id] || fsrsLib.emptyCard(now), now);
    reviewRatings.querySelectorAll('.rate-btn').forEach(function(btn) {
      btn.disabled = false;
      btn.querySelector('small').textContent = fsrsLib.formatWait(options[btn.dataset.rating].due, now);
    });
    reviewRatings.hidden = false;
  }

  async function rateCard(rating) {
    if (!reviewCard) return;
    var card = reviewCard;
    var now  = new Date();
    var before = progress[card.id];
    var next = fsrsLib.schedule(before || fsrsLib.emptyCard(now), now)[rating];
    var row = {
      user_id: reviewUserId, question_id: card.id, state: next.state,
      stability: next.stability, difficulty: next.difficulty, due: next.due,
      last_review: next.last_review, reps: next.reps, lapses: next.lapses, updated_at: now.toISOString()
    };
    reviewRatings.querySelectorAll('.rate-btn').forEach(function(btn) { btn.disabled = true; });
    progress[card.id] = Object.assign({ first_review: before ? before.first_review : now.toISOString() }, row);
    showNextReview();
    try {
      var auth = await import('./js/auth-client.js');
      var result = await auth.supabase.from('question_progress').upsert(row, { onConflict: 'user_id,question_id' });
      if (result.error) throw result.error;
    } catch (error) {
      if (before) progress[card.id] = before; else delete progress[card.id];
      updateReviewStats();
      showReportToast('Couldn’t save that rating. Check your connection and try again.');
    }
  }

  reviewRatings.addEventListener('click', function(e) {
    var btn = e.target.closest('.rate-btn');
    if (btn && !btn.disabled) rateCard(Number(btn.dataset.rating));
  });

  reviewToggle.addEventListener('change', async function() {
    if (reviewToggle.checked) {
      reviewToggle.disabled = true;
      try {
        await loadProgress();
      } catch (error) {
        reviewToggle.checked = false;
        reviewToggle.disabled = false;
        showReportToast('Couldn’t load your review progress. Please try again.');
        return;
      }
      reviewToggle.disabled = false;
      if (viewToggle.checked) { viewToggle.checked = false; viewToggle.dispatchEvent(new Event('change')); }
      reviewMode = true;
      gridToggleGrp.hidden = true;
      cardNavRow.hidden = true;
      reviewStats.hidden = false;
      renderReview();
    } else {
      reviewMode = false;
      reviewCard = null;
      gridToggleGrp.hidden = false;
      cardNavRow.hidden = false;
      reviewStats.hidden = true;
      reviewDone.hidden = true;
      reviewRatings.hidden = true;
      applyFilters();
    }
  });


  // ---- Paste an interview (AI reads the notes, member checks every row) ----
  var importBtn     = document.getElementById('import-btn');
  var importDialog  = document.getElementById('import-dialog');
  var importForm    = document.getElementById('import-form');
  var importText    = document.getElementById('import-text');
  var importFirm    = document.getElementById('import-firm');
  var importDetails = document.getElementById('import-details');
  var importRowsEl  = document.getElementById('import-rows');
  var importError   = document.getElementById('import-error');
  var importSubmit  = document.getElementById('import-submit');
  var importBack    = document.getElementById('import-back');
  var importSummary = document.getElementById('import-summary');
  var stepPaste     = document.getElementById('import-step-paste');
  var stepReview    = document.getElementById('import-step-review');
  var importRows    = [];
  var MAX_IMPORT_NEW = 20; // the database allows 20 new questions per person per hour

  importBtn.hidden = !fromDatabase;

  function fillDatalist(id, values) {
    document.getElementById(id).innerHTML = values.map(function(v) { return '<option value="' + escHtml(v) + '">'; }).join('');
  }

  function showImportStep(step) {
    stepPaste.hidden  = step !== 'paste';
    stepReview.hidden = step !== 'review';
    importBack.textContent = step === 'paste' ? 'Cancel' : 'Back';
    importError.textContent = '';
    updateImportSummary();
  }

  importBtn.addEventListener('click', function() {
    importRows = [];
    importRowsEl.innerHTML = '';
    importSubmit.disabled = false;
    showImportStep('paste');
    importDialog.showModal();
    importText.focus();
  });

  importBack.addEventListener('click', function() {
    if (!stepReview.hidden && !importRows.some(function(r) { return r.done; })) showImportStep('paste');
    else importDialog.close();
  });

  async function ensureSimilarIndex() {
    if (!findSimilar) {
      var lib = await import('./js/similar.js');
      findSimilar = lib.buildIndex(QUESTIONS);
    }
    return findSimilar;
  }

  async function readWithAI() {
    var text = importText.value.trim();
    if (text.length < 15) { importError.textContent = 'Paste your interview notes first.'; return; }
    importSubmit.disabled = true;
    importSubmit.textContent = 'Reading…';
    importError.textContent = '';
    try {
      var auth = await import('./js/auth-client.js');
      var result = await auth.supabase.functions.invoke('parse-interview', {
        body: { text: text, topics: optionValues(filterTopic), firms: firmChoices() }
      });
      if (result.error) {
        var detail = await (result.error.context && result.error.context.json ? result.error.context.json().catch(function() { return null; }) : null);
        throw new Error((detail && detail.error) || result.error.message);
      }
      await buildImportRows(result.data);
      showImportStep('review');
    } catch (error) {
      importError.textContent = error.message || 'Could not read that. Please try again.';
    } finally {
      importSubmit.disabled = false;
      if (!stepPaste.hidden) importSubmit.innerHTML = '&#10024; Read with AI';
    }
  }

  async function buildImportRows(data) {
    var find = await ensureSimilarIndex();
    var firms = firmChoices();
    var firm = (data.firm || '').trim();
    importFirm.value = firms.find(function(f) { return f.toLowerCase() === firm.toLowerCase(); }) || firm;
    importDetails.value = data.details || '';
    fillDatalist('import-firm-list', firms);
    fillDatalist('import-topic-list', optionValues(filterTopic));

    // Join follow-ups to the question they follow, like the rest of the bank ("Follow-up 1: …").
    var parents = [];
    var rowOf = {};
    // Same guard as the server: never join more follow-ups than the notes mention.
    var notesFollowUps = (importText.value.match(/follow[\s-]*up|followup/gi) || []).length;
    var claimedFollowUps = (data.questions || []).filter(function(q) { return typeof q.follow_up_of === 'number'; }).length;
    if (claimedFollowUps > notesFollowUps) (data.questions || []).forEach(function(q) { q.follow_up_of = null; });
    (data.questions || []).forEach(function(q, i) {
      var parent = typeof q.follow_up_of === 'number' && /follow[\s-]*up|followup/i.test(importText.value) ? rowOf[q.follow_up_of] : undefined;
      if (parent) { parent.followUps.push(q.question); rowOf[i] = parent; return; }
      var row = { base: q.question, followUps: [], type: q.type, difficulty: q.difficulty, topic: q.topic, include: true, answer: '', autoAi: true };
      rowOf[i] = row;
      parents.push(row);
    });
    importRows = parents.map(function(row) {
      row.question = row.base + row.followUps.map(function(f, k) { return '\nFollow-up ' + (k + 1) + ': ' + f; }).join('');
      row.matches = find(row.base, 3, 0.3);
      row.action = row.matches.length && row.matches[0].score >= 0.5 ? 'same:0' : 'new';
      return row;
    });
    renderImportRows();
  }

  function renderImportRows() {
    importRowsEl.innerHTML = importRows.map(function(row, i) {
      var typeOpts = [['technical', 'Technical'], ['behavioral', 'Behavioral']].map(function(o) {
        return '<option value="' + o[0] + '"' + (row.type === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('');
      var diffOpts = ['Basic', 'Advanced'].map(function(o) {
        return '<option' + (row.difficulty === o ? ' selected' : '') + '>' + o + '</option>'; }).join('');
      var match = row.matches.length ? '<div class="import-match"><div class="import-match-title">Already in the Question Bank? <small>Picking one tags that card with your interview instead of adding a copy.</small></div>' +
        '<label><input type="radio" name="act-' + i + '" value="new"' + (row.action === 'new' ? ' checked' : '') + '><span>No, add it as a new question</span></label>' +
        row.matches.map(function(m, k) {
          return '<label><input type="radio" name="act-' + i + '" value="same:' + k + '"' + (row.action === 'same:' + k ? ' checked' : '') + '><span><b>Same question:</b> ' +
            escHtml(m.question.question.length > 180 ? m.question.question.slice(0, 180) + '…' : m.question.question) +
            (m.score >= 0.65 ? ' <small>(very similar)</small>' : '') + '</span></label>';
        }).join('') + '</div>' : '';
      return '<div class="import-row' + (row.include ? '' : ' off') + (row.done ? ' done' : '') + (row.failed ? ' failed' : '') + '" data-row="' + i + '">' +
        '<div class="import-row-head"><span>Question ' + (i + 1) + (row.followUps.length ? ' · includes ' + row.followUps.length + ' follow-up' + (row.followUps.length > 1 ? 's' : '') : '') + '</span>' +
          '<span class="import-row-status">' + escHtml(row.status || '') + '</span>' +
          '<label><input type="checkbox" data-field="include"' + (row.include ? ' checked' : '') + (row.done ? ' disabled' : '') + '> Include</label></div>' +
        '<textarea data-field="question" maxlength="4000"' + (row.done ? ' disabled' : '') + '>' + escHtml(row.question) + '</textarea>' +
        '<div class="import-fields">' +
          '<select data-field="type" aria-label="Type"' + (row.done ? ' disabled' : '') + '>' + typeOpts + '</select>' +
          '<select data-field="difficulty" aria-label="Difficulty"' + (row.done ? ' disabled' : '') + '>' + diffOpts + '</select>' +
          '<input class="topic" type="text" data-field="topic" list="import-topic-list" maxlength="60" aria-label="Topic" placeholder="Topic" value="' + escHtml(row.topic || '') + '"' + (row.done ? ' disabled' : '') + '>' +
        '</div>' +
        (row.done ? '' : '<div class="import-answer"' + (row.action === 'new' ? '' : ' hidden') + '>' +
          '<textarea data-field="answer" maxlength="8000" placeholder="Your answer (optional)">' + escHtml(row.answer || '') + '</textarea>' +
          '<label class="auto-ai"><input type="checkbox" data-field="autoAi"' + (row.autoAi ? ' checked' : '') + '> &#10024; If I leave it blank, write an AI answer</label>' +
        '</div>') +
        (row.done ? '' : match) +
      '</div>';
    }).join('');
    updateImportSummary();
  }

  function updateImportSummary() {
    if (stepReview.hidden) {
      importSummary.textContent = '';
      importSubmit.innerHTML = '&#10024; Read with AI';
      return;
    }
    var todo = importRows.filter(function(r) { return r.include && !r.done; });
    var added = todo.filter(function(r) { return r.action === 'new'; }).length;
    var tagged = todo.length - added;
    importSummary.textContent = todo.length ? '' : 'Nothing selected.';
    importSubmit.textContent = todo.length
      ? 'Add ' + (added ? added + ' new' : '') + (added && tagged ? ' · ' : '') + (tagged ? 'tag ' + tagged + ' existing' : '')
      : 'Add';
    importSubmit.disabled = !todo.length;
  }

  importRowsEl.addEventListener('input', onImportEdit);
  importRowsEl.addEventListener('change', onImportEdit);
  function onImportEdit(e) {
    var el = e.target;
    var rowEl = el.closest('[data-row]');
    if (!rowEl) return;
    var row = importRows[Number(rowEl.dataset.row)];
    importError.textContent = '';
    if (el.type === 'radio') {
      row.action = el.value;
      var answerBox = rowEl.querySelector('.import-answer');
      if (answerBox) answerBox.hidden = row.action !== 'new';
    }
    else if (el.dataset.field === 'autoAi') row.autoAi = el.checked;
    else if (el.dataset.field === 'include') { row.include = el.checked; rowEl.classList.toggle('off', !el.checked); }
    else if (el.dataset.field) row[el.dataset.field] = el.value;
    updateImportSummary();
  }

  async function saveImport() {
    var firm = importFirm.value.trim();
    var details = importDetails.value.trim();
    var todo = importRows.filter(function(r) { return r.include && !r.done; });
    var newCount = todo.filter(function(r) { return r.action === 'new'; }).length;
    if (todo.some(function(r) { return r.action !== 'new'; }) && !firm && !details) {
      importError.textContent = 'Add the firm or interview details at the top so the existing questions can be tagged.';
      importFirm.focus();
      return;
    }
    var bad = todo.find(function(r) { return r.action === 'new' && (r.question.trim().length < 10 || !r.topic.trim()); });
    if (bad) {
      importError.textContent = 'Question ' + (importRows.indexOf(bad) + 1) + ' needs the full question and a topic.';
      return;
    }
    if (newCount > MAX_IMPORT_NEW) {
      importError.textContent = 'You can add up to ' + MAX_IMPORT_NEW + ' new questions at a time. Untick a few and add the rest later.';
      return;
    }
    importSubmit.disabled = true;
    importBack.disabled = true;
    importSubmit.textContent = 'Checking…';
    var fresh = await fetchJustAdded().catch(function() { return []; });
    var switched = 0;
    for (var j = 0; j < todo.length; j++) {
      if (todo[j].action !== 'new') continue;
      var hit = await justAddedMatch(fresh, todo[j].base || todo[j].question);
      if (hit) {
        todo[j].matches = [hit].concat(todo[j].matches.filter(function(m) { return m.question.id !== hit.question.id; })).slice(0, 3);
        todo[j].action = 'same:0';
        switched++;
      }
    }
    if (switched) {
      importBack.disabled = false;
      renderImportRows();
      importError.textContent = switched + (switched === 1 ? ' question was' : ' questions were') +
        ' just added by someone else and look the same as yours, so we switched ' + (switched === 1 ? 'it' : 'them') +
        ' to Same question. Check and click Add again.';
      return;
    }
    var auth = await import('./js/auth-client.js');
    // Members' own answers are used as typed; blank ones get an AI answer if that row's tick is on.
    var newRows = todo.filter(function(r) { return r.action === 'new' && !r.answer.trim() && r.autoAi; });
    if (newRows.length) {
      var written = 0;
      importSubmit.textContent = 'Writing answers 0/' + newRows.length + '…';
      // 3 at a time; a question whose answer fails is still added, just without an answer.
      var queue = newRows.slice();
      var worker = async function() {
        while (queue.length) {
          var r = queue.shift();
          if (r.aiAnswer) { written++; continue; }
          try {
            var res = await auth.supabase.functions.invoke('suggest-answer', { body: { question: r.question, topic: r.topic.trim(), type: r.type } });
            if (!res.error && res.data && res.data.answer) r.aiAnswer = res.data.answer;
          } catch (e) { /* add without an answer */ }
          written++;
          importSubmit.textContent = 'Writing answers ' + written + '/' + newRows.length + '…';
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    }
    importSubmit.textContent = 'Saving…';
    var added = 0, tagged = 0, failed = 0;
    for (var i = 0; i < todo.length; i++) {
      var row = todo[i];
      try {
        if (row.action === 'new') {
          var result = await auth.supabase.rpc('submit_question', {
            question: row.question,
            answer: row.answer.trim() || (row.autoAi && row.aiAnswer) || '',
            topic: row.topic.trim(), difficulty: row.difficulty,
            type: row.type, firm: firm, details: details,
            answer_is_ai: !row.answer.trim() && !!(row.autoAi && row.aiAnswer)
          });
          if (result.error) throw result.error;
          await showSavedQuestion(result.data);
          row.status = '✓ Added';
          added++;
        } else {
          await tagExisting(row.matches[Number(row.action.split(':')[1])].question, firm, details);
          row.status = '✓ Tagged existing question';
          tagged++;
        }
        row.done = true;
        row.failed = false;
      } catch (error) {
        row.failed = true;
        row.status = error.message || 'Could not save';
        failed++;
      }
    }
    importBack.disabled = false;
    renderImportRows();
    var summary = (added ? 'Added ' + added + ' new question' + (added === 1 ? '' : 's') : '') +
      (added && tagged ? ' and t' : (tagged ? 'T' : '')) + (tagged ? 'agged ' + tagged + ' existing one' + (tagged === 1 ? '' : 's') : '') + '.';
    if (!failed) {
      importDialog.close();
      showReportToast('Thanks! ' + summary);
    } else {
      importError.textContent = (added || tagged ? summary + ' ' : '') + failed + ' couldn’t be saved (in red). Fix them and click Add again, or close.';
    }
  }

  importForm.addEventListener('submit', function(e) {
    e.preventDefault();
    if (!stepPaste.hidden) readWithAI();
    else saveImport();
  });

  // ---- Initial load ----
  syncFilterOptions();
  applyFilters();
  // Opened from Profile -> Bookmarks: questionbank.html?q=123 starts on that question.
  (function openLinkedQuestion() {
    var wanted = Number(new URLSearchParams(location.search).get('q'));
    if (!wanted || reviewMode) return;
    var at = filteredCards.findIndex(function(c) { return c.id === wanted; });
    if (at < 0) return;
    currentIndex = at;
    if (viewMode === 'single') renderCard();
  })();
}
