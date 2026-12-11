/* ================================
   AUTHORIZATION GUARD
================================ */
(function guardProtectedPages() {
  var page = window.location.pathname.split('/').pop() || 'index.html';
  var publicPages = new Set(['index.html', 'reset-password.html', '']);
  if (publicPages.has(page)) return;

  document.documentElement.style.visibility = 'hidden';

  import('./js/auth-client.js')
    .then(async function(auth) {
      var user = await auth.requireApprovedUser();
      if (!user) return;

      var memberships = await auth.getMyMemberships();
      var roles = memberships.map(function(item) { return item.role; });
      function has(role) { return roles.indexOf(role) !== -1; }

      // General members (outside the group) only get Home, Question Bank,
      // Study Guide, and their Profile.
      var generalOnly = roles.length > 0 && roles.every(function(role) { return role === 'general'; });
      var MEMBER_PAGES = ['leaderboard.html', 'quiz-leaderboard.html', 'groups.html', 'quizzes.html', 'quiz.html',
        'grading.html', 'grade-quiz.html', 'quiz-release.html', 'quiz-admin.html', 'admin.html', 'question-reports.html'];
      if (generalOnly && MEMBER_PAGES.indexOf(page) !== -1) {
        window.location.replace('home.html');
        return;
      }

      document.documentElement.style.visibility = '';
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

      var navRight = document.querySelector('.nav-right');
      if (!navRight) return;

      // Role-only pages sit under the member's role.
      var roleMenu = '';
      if (has('admin')) {
        roleMenu = navMenu('Admin', [
          link('admin.html', 'Members &amp; Groups'),
          link('quiz-admin.html', 'Manage Quizzes'),
          link('question-reports.html', 'Question Reports')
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
        (generalOnly
          ? '<a href="profile.html" class="nav-menu-trigger' + (page === 'profile.html' ? ' active' : '') + '">Profile</a>'
          : navMenu('Account', [
            link('profile.html', 'My Profile'),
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

// Questions come from the database. Until an Admin imports them there,
// the built-in questions.js file is used instead.
function loadQuestionBank() {
  var PAGE = 1000;
  return import('./js/auth-client.js')
    .then(async function(auth) {
      var questions = [];
      for (var from = 0; ; from += PAGE) {
        var result = await auth.supabase.from('question_bank')
          .select('id, question, answer, topic, difficulty, type, firms, source, is_new, is_contributed')
          .eq('active', true)
          .order('id')
          .range(from, from + PAGE - 1);
        if (result.error) throw result.error;
        questions = questions.concat(result.data);
        if (result.data.length < PAGE) break;
      }
      if (!questions.length) throw new Error('The question bank database is empty.');
      questions.forEach(function(q) { q.reported = q.source; });
      return { questions: questions, fromDatabase: true };
    })
    .catch(function() {
      return new Promise(function(resolve, reject) {
        var script = document.createElement('script');
        script.src = 'questions.js';
        script.onload = function() { resolve({ questions: QUESTIONS, fromDatabase: false }); };
        script.onerror = reject;
        document.body.appendChild(script);
      });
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
  var cardAnswerSec  = document.getElementById('card-answer-section');
  var cardTopicBadge = document.getElementById('card-topic-badge');
  var cardNewBadge   = document.getElementById('card-new-badge');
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
  var filterFirm     = document.getElementById('filter-firm');
  var resetBtn       = document.getElementById('btn-reset-filters');
  var viewToggle     = document.getElementById('view-mode-toggle');
  var gridContainer  = document.getElementById('grid-cards-container');

  // ---- Hide / show answer ----
  function hideAnswer() {
    cardAnswerSec.classList.remove('visible');
    showAnswerBtn.style.display = 'inline-block';
    hideAnswerBtn.style.display = 'none';
  }

  function showAnswer() {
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
    cardContribBadge.hidden    = !card.is_contributed;
    cardQuestion.textContent   = card.question;
    cardAnswerText.textContent = card.answer || 'No answer provided for this question.';
    cardReported.textContent   = card.reported ? 'Source: ' + card.reported : '';
    cardReported.hidden        = !card.reported;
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
            (card.is_new ? '<span class="qb-new-badge">New</span>' : '') +
            '<div class="card-badges"><span class="gc-badge" style="color:' + tagColor + ';border-color:' + tagBorder + '">' + escHtml(card.topic || 'General') + '</span>' +
            (card.is_contributed ? '<span class="qb-contrib-badge">Contributed by AIG member</span>' : '') + '</div>' +
            '<p class="gc-question">' + escHtml(card.question) + '</p>' +
            '<div class="gc-hint">Click to reveal answer</div>' +
          '</div>' +
          '<div class="gc-card-back">' +
            '<span class="gc-badge" style="color:' + tagColor + ';border-color:' + tagBorder + '">' + escHtml(card.topic || 'General') + '</span>' +
            '<p class="gc-answer-label">Answer</p>' +
            '<p class="gc-answer">' + escHtml(card.answer || 'No answer provided.') + '</p>' +
            (card.reported ? '<p class="gc-reported">Source: ' + escHtml(card.reported) + '</p>' : '') +
            (fromDatabase ? '<button type="button" class="gc-report" data-report="' + card.id + '">Report question</button>' : '') +
          '</div>' +
        '</div>';

      el.addEventListener('click', function() { el.classList.toggle('flipped'); });
      gridContainer.appendChild(el);
    });
  }

  // ---- Apply filters ----
  function matchesFilters(q) {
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
    if (viewMode === 'grid') {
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
  filterFirm.addEventListener('change', applyFilters);

  // ---- Reset button ----
  resetBtn.addEventListener('click', function() {
    filterType.value  = 'all';
    filterTopic.value = 'all';
    filterDiff.value  = 'all';
    filterFirm.value  = 'all';
    applyFilters();
  });

  // ---- Navigation ----
  showAnswerBtn.addEventListener('click', showAnswer);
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
    if (viewMode !== 'single' || !filteredCards.length) return;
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
    if (reportDialog.open || addDialog.open || (e.target.closest && e.target.closest('input, textarea'))) return;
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
    }
  });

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
  }

  function toggleNewName(select) {
    var input = select.parentNode.querySelector('.new-name');
    input.hidden = select.value !== NEW_OPTION;
    if (!input.hidden) input.focus();
  }

  addBtn.addEventListener('click', function() {
    addForm.reset();
    addError.textContent = '';
    aiNote.hidden = true;
    // Start from the filters the member is looking at.
    if (filterType.value !== 'all') addForm.elements.type.value = filterType.value;
    if (filterDiff.value !== 'all') addForm.elements.difficulty.value = filterDiff.value;
    fillSelect(addTopic, null, optionValues(filterTopic), '+ Add a new topic…');
    fillSelect(addFirm, { label: 'Not from a specific firm', value: '' },
      optionValues(filterFirm).filter(function(v) { return v !== 'Unspecified'; }), '+ Add a new firm…');
    if (filterTopic.value !== 'all') addTopic.value = filterTopic.value;
    if (filterFirm.value !== 'all' && filterFirm.value !== 'Unspecified') addFirm.value = filterFirm.value;
    toggleNewName(addTopic);
    toggleNewName(addFirm);
    addDialog.showModal();
  });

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
      var auth = await import('./js/auth-client.js');
      var result = await auth.supabase.rpc('submit_question', {
        question: f.question.value, answer: f.answer.value, topic: topic,
        difficulty: f.difficulty.value, type: f.type.value, firm: firm, details: f.details.value
      });
      if (result.error) throw result.error;
      // Read it back so the card shows the saved spelling of the topic and firm.
      var saved = await auth.supabase.from('question_bank')
        .select('id, question, answer, topic, difficulty, type, firms, source, is_new, is_contributed').eq('id', result.data).maybeSingle();
      if (saved.data) {
        saved.data.reported = saved.data.source;
        QUESTIONS.push(saved.data);
        syncFilterOptions();
        // Add it to the end of the current deck without reshuffling.
        if (matchesFilters(saved.data)) {
          filteredCards.push(saved.data);
          if (viewMode === 'grid') { renderGrid(); }
          else if (filteredCards.length === 1) { currentIndex = 0; renderCard(); }
          else {
            qbCount.textContent     = filteredCards.length.toLocaleString() + ' questions';
            cardCounter.textContent = 'Card ' + (currentIndex + 1) + ' of ' + filteredCards.length;
          }
        }
      }
      addDialog.close();
      showReportToast('Question added to the Question Bank.');
    } catch (error) {
      addError.textContent = error.message || 'Could not add the question. Please try again.';
    } finally {
      addSubmit.disabled = false;
    }
  });

  // ---- Initial load ----
  syncFilterOptions();
  applyFilters();
}
