'use client';

import { useState } from 'react';
import { HELP_TOPICS, type HelpTopic, isHelpVideo, LIMITS, NOTICE_HOURS, type NoticeHours, TICKET_CATEGORIES, type TicketCategory } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Chip } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { TALK } from '../../../lib/page-icons';
import { useTabInAddress } from '../../../lib/useTabInAddress';
import { ControlLines } from '../_admin/ControlLines';
import lines from '../_admin/ControlLines.module.css';
import { AddButton, type Column, ControlCard, ControlTable, ControlTabs, NameCell, RowButton, useControlTable } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import { Fact, InfoCard, type State, StateLine } from '../_admin/InfoCard';
import { adminErrorText, MEMBER_ROLES, type MemberRole } from '../_admin/member-types';
import { ALERT } from '../_admin/MemberRows';
import members from '../_admin/Members.module.css';
import { ReasonDialog } from '../_admin/ReasonDialog';
import { FIRST, type Place, useList } from '../_admin/useList';
import { NoticeLine } from '../_support/NoticeStrip';
import { whenOf } from '../_tickets/ticket-types';
import styles from './Content.module.css';
import { type Article, NOTHING, type ProblemNotice, type Reply, rolesText, shownState } from './content-types';
import { RolesPick } from './RolesPick';
import { WordsDialog } from './WordsDialog';

const QUESTION = 'M9.200 9a3 3 0 1 1 4.300 3c-1 .600-1.500 1-1.500 2M12 17v.010M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0';
const PLAY = 'M7 4v16l13-8z';
const TABS = ['ARTICLES', 'REPLIES', 'NOTICE'] as const;
type Tab = (typeof TABS)[number];

/** Staff > "Help and notices" (P7 "Help content"; Phase 9.10): the questions with answers and videos, the ready replies, and "known problem". */
export function HelpContentScreen() {
  const { messages } = usePreferences();
  const t = messages.helpContent;
  const [tab, setTab] = useTabInAddress<Tab>('show', 'ARTICLES', { REPLIES: 'replies', NOTICE: 'notice' });
  const wide = useControlTable();
  const tabs = <ControlTabs label={t.title} value={tab} onChange={setTab} options={TABS.map((value) => ({ value, label: t.tabs[value] }))} />;
  const part = tab === 'ARTICLES' ? <Articles head={tabs} /> : tab === 'REPLIES' ? <Replies head={tabs} /> : <Notices head={tabs} />;
  return wide ? (
    <div className={`${members.page} ${control.page}`}>{part}</div>
  ) : (
    <div className={lines.page}>
      {tabs}
      {part}
    </div>
  );
}

/** What an article and a ready reply have in common: open to look, change, hide and show again. */
function useWork<T extends { id: string; shown: boolean }>(path: string, reload: () => unknown) {
  const { messages } = usePreferences();
  const toast = useToast();
  const [form, setForm] = useState<{ row?: T } | null>(null);
  const [card, setCard] = useState<T | null>(null);
  const done = (text: string) => {
    setForm(null);
    setCard(null);
    toast(text);
    void reload();
  };
  const flip = async (row: T) => {
    const res = await api(`${path}/${row.id}/shown`, { method: 'POST', body: { shown: !row.shown } });
    done(res.ok ? (row.shown ? messages.helpContent.nowHidden : messages.helpContent.nowShown) : adminErrorText(messages, res));
  };
  return { form, setForm, card, setCard, done, flip };
}

function Articles({ head }: { head: React.ReactNode }) {
  const { messages, locale } = usePreferences();
  const t = messages.helpContent;
  const { topics } = messages.help.faq;
  const wide = useControlTable();
  const [topic, setTopic] = useState<HelpTopic | ''>('');
  const [video, setVideo] = useState(false);
  const [place, setPlace] = useState<Place>(FIRST);
  const list = useList<Article>(`/help-content/articles?${new URLSearchParams({ ...(topic && { topic }), ...(video && { video: '1' }) })}`, place, setPlace);
  const { form, setForm, card, setCard, done, flip } = useWork<Article>('/help-content/articles', list.load);
  const topicList = [{ value: '', label: t.allTopics }, ...HELP_TOPICS.map((value) => ({ value, label: topics[value] }))];
  const filters = (
    <div className={styles.filters}>
      <SelectBox
        className={styles.select}
        label={t.topic}
        text={topicList.find((o) => o.value === topic)?.label ?? ''}
        value={topic}
        options={topicList}
        onChange={(value) => {
          setTopic(value as HelpTopic | '');
          setPlace(FIRST);
        }}
      />
      <Chip
        selected={video}
        onClick={() => {
          setVideo(!video);
          setPlace(FIRST);
        }}
      >
        {t.videos}
      </Chip>
    </div>
  );
  const add = <AddButton text={t.addArticle} onClick={() => setForm({})} />;
  const empty = { icon: QUESTION, title: video ? t.noVideos : t.noArticles, sub: video ? t.noVideosSub : undefined };
  const watch = (a: Article) =>
    a.video ? (
      <a href={a.video} target="_blank" rel="noopener noreferrer" className={styles.watch} aria-label={`${t.watch}: ${a.question[locale]}`}>
        <Icon path={PLAY} size={13} strokeWidth={2.2} />
        {t.watch}
      </a>
    ) : null;
  const columns: Column<Article>[] = [
    { label: t.question, cell: (a) => <NameCell square mark={<Icon path={QUESTION} size={18} />} name={a.question[locale]} sub={topics[a.topic]} /> },
    { label: t.forWhom, width: 230, cell: (a) => rolesText(messages, a.roles) },
    { label: t.video, width: 110, cell: (a) => watch(a) ?? '—' },
    { label: t.state, width: 120, cell: (a) => <StateLine {...shownState(messages, a.shown)} /> },
  ];
  return (
    <>
      {wide ? (
        <ControlCard head={head} right={add}>
          <div className={styles.row}>{filters}</div>
          <ControlTable list={list} columns={columns} empty={empty} action={{ label: messages.admin.action, width: 215, cell: (a) => <Buttons row={a} name={a.question[locale]} onChange={() => setForm({ row: a })} onFlip={() => void flip(a)} /> }} />
        </ControlCard>
      ) : (
        <ControlLines
          list={list}
          add={add}
          strip={filters}
          empty={empty}
          onOpen={setCard}
          line={(a) => ({ mark: <Icon path={a.video ? PLAY : QUESTION} size={19} />, name: a.question[locale], badge: a.shown ? undefined : shownState(messages, false), sub: <p className={lines.small}>{topics[a.topic]}</p>, third: <p className={styles.small}>{rolesText(messages, a.roles)}</p> })}
        />
      )}
      {card && !form ? (
        <InfoCard
          mark={<Icon path={QUESTION} size={20} />}
          name={card.question[locale]}
          under={<StateLine {...shownState(messages, card.shown)} />}
          facts={
            <>
              <Fact label={t.topic}>{topics[card.topic]}</Fact>
              <Fact label={t.forWhom}>{rolesText(messages, card.roles)}</Fact>
              {card.video ? <Fact label={t.video}>{watch(card)}</Fact> : null}
            </>
          }
          buttons={cardButtons(messages, card, () => setForm({ row: card }), () => void flip(card))}
          onClose={() => setCard(null)}
          text={<p className={styles.answer}>{card.answer[locale]}</p>}
        />
      ) : null}
      {form ? <ArticleDialog article={form.row} topic={topic || undefined} onClose={() => setForm(null)} onDone={() => done(messages.settings.saved)} /> : null}
    </>
  );
}

function Buttons({ row, name, onChange, onFlip }: { row: { shown: boolean }; name: string; onChange: () => void; onFlip: () => void }) {
  const t = usePreferences().messages.helpContent;
  return (
    <>
      <RowButton text={t.change} name={name} onClick={onChange} />
      <RowButton text={row.shown ? t.hide : t.show} name={name} onClick={onFlip} />
    </>
  );
}
const cardButtons = (messages: ReturnType<typeof usePreferences>['messages'], row: { shown: boolean }, change: () => void, flip: () => void) => [
  <Button key="flip" variant="secondary" fullWidth onClick={flip}>
    {row.shown ? messages.helpContent.hide : messages.helpContent.show}
  </Button>,
  <Button key="change" fullWidth onClick={change}>
    {messages.helpContent.change}
  </Button>,
];

function ArticleDialog({ article, topic: first, onClose, onDone }: { article?: Article; topic?: HelpTopic; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.helpContent;
  const [topic, setTopic] = useState<HelpTopic>(article?.topic ?? first ?? 'ACCOUNT');
  const [roles, setRoles] = useState<MemberRole[]>(article?.roles ?? [...MEMBER_ROLES]);
  const [video, setVideo] = useState(article?.video ?? '');
  const [left, setLeft] = useState(false);
  const link = video.trim();
  const fine = link === '' || isHelpVideo(link);
  return (
    <WordsDialog
      title={article ? t.changeArticle : t.addArticle}
      icon={QUESTION}
      button={messages.staff.save}
      fields={[
        { label: t.question, most: LIMITS.helpQuestion, start: article?.question ?? NOTHING },
        { label: t.answer, most: LIMITS.helpAnswer, rows: 6, start: article?.answer ?? NOTHING },
      ]}
      blocked={roles.length === 0 || !fine}
      changed={!article || topic !== article.topic || [...roles].sort().join() !== [...article.roles].sort().join() || link !== (article.video ?? '')}
      top={
        <>
          <div>
            <p className={styles.label}>{t.topic}</p>
            <SelectBox className={styles.select} label={t.topic} text={messages.help.faq.topics[topic]} value={topic} options={HELP_TOPICS.map((value) => ({ value, label: messages.help.faq.topics[value] }))} onChange={(value) => setTopic(value as HelpTopic)} />
          </div>
          <RolesPick roles={roles} onChange={setRoles} />
        </>
      }
      bottom={() => (
        <TextField label={t.videoLink} placeholder="https://youtu.be/..." help={t.videoHelp} value={video} maxLength={LIMITS.helpVideo} inputMode="url" autoComplete="off" autoCapitalize="none" onChange={(e) => setVideo(e.target.value)} onBlur={() => setLeft(true)} error={left && !fine ? t.videoHint : undefined} />
      )}
      send={([question, answer]) => api(article ? `/help-content/articles/${article.id}` : '/help-content/articles', { method: 'POST', body: { topic, roles, question, answer, video: link || null } })}
      onClose={onClose}
      onDone={onDone}
    />
  );
}

function Replies({ head }: { head: React.ReactNode }) {
  const { messages, locale } = usePreferences();
  const t = messages.helpContent;
  const { kinds } = messages.support;
  const wide = useControlTable();
  const [category, setCategory] = useState<TicketCategory | ''>('');
  const [place, setPlace] = useState<Place>(FIRST);
  const list = useList<Reply>(`/help-content/replies?${new URLSearchParams(category && { category })}`, place, setPlace);
  const { form, setForm, card, setCard, done, flip } = useWork<Reply>('/help-content/replies', list.load);
  const options = [{ value: '', label: messages.tickets.allKinds }, ...TICKET_CATEGORIES.map((value) => ({ value, label: kinds[value] }))];
  const kindOf = (r: Reply) => (r.category ? kinds[r.category] : t.everyTicket);
  const filter = (
    <div className={styles.filters}>
      <SelectBox
        className={styles.select}
        label={messages.tickets.kind}
        text={options.find((o) => o.value === category)?.label ?? ''}
        value={category}
        options={options}
        onChange={(value) => {
          setCategory(value as TicketCategory | '');
          setPlace(FIRST);
        }}
      />
    </div>
  );
  const add = <AddButton text={t.addReply} onClick={() => setForm({})} />;
  const empty = { icon: TALK, title: t.noReplies };
  return (
    <>
      {wide ? (
        <ControlCard head={head} right={add}>
          <div className={styles.row}>{filter}</div>
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              { label: t.reply, width: 330, cell: (r) => <NameCell square mark={<Icon path={TALK} size={18} />} name={r.name[locale]} sub={kindOf(r)} /> },
              { label: t.words, cell: (r) => <p className={styles.twoLines}>{r.words[locale]}</p> },
              { label: t.state, width: 120, cell: (r) => <StateLine {...shownState(messages, r.shown)} /> },
            ]}
            action={{ label: messages.admin.action, width: 215, cell: (r) => <Buttons row={r} name={r.name[locale]} onChange={() => setForm({ row: r })} onFlip={() => void flip(r)} /> }}
          />
        </ControlCard>
      ) : (
        <ControlLines list={list} add={add} strip={filter} empty={empty} onOpen={setCard} line={(r) => ({ mark: <Icon path={TALK} size={19} />, name: r.name[locale], badge: r.shown ? undefined : shownState(messages, false), sub: <p className={lines.small}>{kindOf(r)}</p> })} />
      )}
      {card && !form ? (
        <InfoCard mark={<Icon path={TALK} size={20} />} name={card.name[locale]} under={<StateLine {...shownState(messages, card.shown)} />} facts={<Fact label={messages.tickets.kind}>{kindOf(card)}</Fact>} buttons={cardButtons(messages, card, () => setForm({ row: card }), () => void flip(card))} onClose={() => setCard(null)}
          text={<p className={styles.answer}>{card.words[locale]}</p>}
        />
      ) : null}
      {form ? <ReplyDialog reply={form.row} category={category || null} onClose={() => setForm(null)} onDone={() => done(messages.settings.saved)} /> : null}
    </>
  );
}

function ReplyDialog({ reply, category: first, onClose, onDone }: { reply?: Reply; category: TicketCategory | null; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.helpContent;
  const [category, setCategory] = useState<TicketCategory | null>(reply ? reply.category : first);
  const options = [{ value: '', label: t.everyTicket }, ...TICKET_CATEGORIES.map((value) => ({ value, label: messages.support.kinds[value] }))];
  return (
    <WordsDialog
      title={reply ? t.changeReply : t.addReply}
      icon={TALK}
      button={messages.staff.save}
      fields={[
        { label: t.reply, most: LIMITS.replyName, start: reply?.name ?? NOTHING },
        { label: t.words, most: LIMITS.ticketWords, rows: 6, start: reply?.words ?? NOTHING },
      ]}
      changed={!reply || category !== reply.category}
      top={
        <div>
          <p className={styles.label}>{t.forTicket}</p>
          <SelectBox className={styles.select} label={t.forTicket} text={options.find((o) => o.value === (category ?? ''))?.label ?? ''} value={category ?? ''} options={options} onChange={(value) => setCategory((value || null) as TicketCategory | null)} />
        </div>
      }
      send={([name, words]) => api(reply ? `/help-content/replies/${reply.id}` : '/help-content/replies', { method: 'POST', body: { category, name, words } })}
      onClose={onClose}
      onDone={onDone}
    />
  );
}

function Notices({ head }: { head: React.ReactNode }) {
  const { messages, locale } = usePreferences();
  const t = messages.helpContent;
  const toast = useToast();
  const wide = useControlTable();
  const [place, setPlace] = useState<Place>(FIRST);
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState<ProblemNotice | null>(null);
  const [card, setCard] = useState<ProblemNotice | null>(null);
  const list = useList<ProblemNotice>('/help-content/notices', place, setPlace);
  const done = (text: string) => {
    setAdding(false);
    setEnding(null);
    setCard(null);
    toast(text);
    void list.load();
  };
  const stateOf = (n: ProblemNotice): State => (n.running ? { tone: 'warn', text: t.running } : { tone: 'off', text: t.over });
  const add = <AddButton text={t.addNotice} onClick={() => setAdding(true)} />;
  const empty = { icon: ALERT, good: true, title: t.noNotices, sub: t.noNoticesSub };
  return (
    <>
      {wide ? (
        <ControlCard head={head} right={add}>
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              { label: t.words, cell: (n) => <NameCell square mark={<Icon path={ALERT} size={18} />} name={<span className={styles.twoLines}>{n.words[locale]}</span>} sub={n.by ? fill(t.by, { n: n.by }) : undefined} /> },
              { label: t.forWhom, width: 220, cell: (n) => rolesText(messages, n.roles) },
              { label: t.from, width: 180, cell: (n) => whenOf(n.createdAt) },
              { label: t.until, width: 180, cell: (n) => whenOf(n.endsAt) },
              { label: t.state, width: 110, cell: (n) => <StateLine {...stateOf(n)} /> },
            ]}
            action={{ label: messages.admin.action, width: 130, cell: (n) => (n.running ? <RowButton text={t.end} name={n.words[locale]} onClick={() => setEnding(n)} /> : null) }}
          />
        </ControlCard>
      ) : (
        <ControlLines list={list} add={add} empty={empty} onOpen={setCard} line={(n) => ({ mark: <Icon path={ALERT} size={19} />, name: n.words[locale], badge: stateOf(n), sub: <p className={lines.small}>{rolesText(messages, n.roles)}</p>, third: <p className={styles.small}>{fill(t.untilLine, { d: whenOf(n.endsAt) })}</p> })} />
      )}
      {card && !ending ? (
        <InfoCard
          mark={<Icon path={ALERT} size={20} />}
          name={t.tabs.NOTICE}
          under={<StateLine {...stateOf(card)} />}
          facts={
            <>
              <Fact label={t.forWhom}>{rolesText(messages, card.roles)}</Fact>
              <Fact label={t.from}>{whenOf(card.createdAt)}</Fact>
              <Fact label={t.until}>{whenOf(card.endsAt)}</Fact>
              {card.by ? <Fact label={t.writtenBy}>{card.by}</Fact> : null}
            </>
          }
          buttons={
            card.running
              ? [
                  <Button key="end" fullWidth onClick={() => setEnding(card)}>
                    {t.end}
                  </Button>,
                ]
              : []
          }
          onClose={() => setCard(null)}
          text={<p className={styles.answer}>{card.words[locale]}</p>}
        />
      ) : null}
      {ending ? <ReasonDialog title={t.endTitle} sub={t.endSub} button={t.end} noReason send={() => api(`/help-content/notices/${ending.id}/end`, { method: 'POST' })} onClose={() => setEnding(null)} onDone={() => done(t.ended)} /> : null}
      {adding ? <NoticeDialog onClose={() => setAdding(false)} onDone={() => done(t.nowShown)} /> : null}
    </>
  );
}

function NoticeDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.helpContent;
  const [roles, setRoles] = useState<MemberRole[]>([...MEMBER_ROLES]);
  const [hours, setHours] = useState<NoticeHours>(6);
  return (
    <WordsDialog
      title={t.addNotice}
      icon={ALERT}
      button={t.tell}
      fields={[{ label: t.words, most: LIMITS.noticeWords, rows: 3, start: NOTHING }]}
      blocked={roles.length === 0}
      top={
        <>
          <RolesPick roles={roles} onChange={setRoles} />
          <div>
            <p className={styles.label}>{t.howLong}</p>
            <OptionGroup label={t.howLong} value={String(hours)} onChange={(value) => setHours(Number(value) as NoticeHours)} options={NOTICE_HOURS.map((h) => ({ value: String(h), label: h < 24 ? fill(t.hours, { n: h }) : h === 24 ? t.day : fill(t.days, { n: h / 24 }) }))} />
          </div>
        </>
      }
      bottom={([words]) => (
        <div>
          <p className={styles.label}>{t.preview}</p>
          <div inert>
            <NoticeLine words={words?.[locale].trim() || t.example} />
          </div>
        </div>
      )}
      send={([words]) => api('/help-content/notices', { method: 'POST', body: { roles, hours, words } })}
      onClose={onClose}
      onDone={onDone}
    />
  );
}
