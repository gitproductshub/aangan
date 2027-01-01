import { expect, test } from '@playwright/test';
import { en } from '../../apps/web/src/i18n/en';
import { gu } from '../../apps/web/src/i18n/gu';
import { hi } from '../../apps/web/src/i18n/hi';

type Texts = typeof en;
const MESSAGES = { en, hi, gu };

/** Everything the black message can say (every `toast(...)` in apps/web/src). A new one goes in here too. */
const all = (m: Texts): string[] => {
  const two = (t: { off: string; on: string }) => [`${m.twoFactor.settingsTitle}: ${t.off}`, `${m.twoFactor.settingsTitle}: ${t.on}`];
  const p = m.property;
  return [
    ...[m.common.comingSoon, m.common.undone, m.session.loggedOut, m.system.timeUp, m.lockScreen.ended, m.customer.saveFail, m.reset.done],
    ...Object.values(m.common.closedNow),
    ...[m.activity.backDone, m.settingsFile.done, m.branding.published],
    ...[m.settings.saved, m.settings.failed, m.settings.phoneSent, m.settings.dataSent, m.settings.emailDoneT],
    ...[m.twoFactor.codesCopied, m.twoFactor.newPhoneDone, ...two(m.twoFactor)],
    ...[m.book.saved, m.book.known, m.book.kept, m.book.reminded, m.book.planned, m.book.deleted, ...Object.values(m.book.wrong)],
    ...[m.diary.known, m.diary.noteSaved, m.diary.deleted, m.diary.excelDone, ...Object.values(m.diary.wrong)],
    ...[m.deal.saved, m.deal.cameSaved, m.deal.takenOut, m.deal.deleted, ...Object.values(m.deal.wrong)],
    ...[m.brokerProfile.saved, m.brokerProfile.photoSaved, m.brokerProfile.photoGone, m.brokerProfile.photoFail, m.brokerProfile.notPhoto],
    ...[m.myServices.errFull, m.myServices.errGone, m.property.removed],
    ...[m.myShop.saved, m.myShop.photo.saved, m.myShop.photo.gone],
    ...[m.myCompany.saved, m.myCompany.logo.saved, m.myCompany.logo.gone, m.myCompany.banner.saved, m.myCompany.banner.gone],
    ...[m.watch.blockedNow, m.watch.openedNow, m.privateData.added, m.privateData.removed],
    ...[m.own.saved, m.own.part, ...Object.values(m.own.done)],
    ...[m.banners.removed, m.banners.errFull, m.banners.errPhoto, m.admin.changed, m.brokerProfile.photoFail, m.events.removed, m.featured.added, m.featured.changed, m.featured.stopped, m.featured.answered, m.download.done],
    ...[m.projectMoney.saved, m.projectMoney.deleted, m.projectMoney.planSaved, m.projectMoney.work.saved, ...Object.values(m.projectMoney.wrong)],
    ...[m.locker.added, m.locker.removed, ...Object.values(m.locker.done), m.locker.ask.sent, m.locker.ask.stopped, ...Object.values(m.locker.wrong), m.partner.sent],
    ...[m.lands.saved, m.lands.paperSaved, m.lands.deleted, ...Object.values(m.lands.wrong)],
    ...[m.myTeam.sent, m.myTeam.noMail, m.myTeam.testMail, m.myTeam.changed, m.myTeam.removed, m.myTeam.takenBack].map((text) => `Rameshbhai: ${text}`), ...Object.values(m.myTeam.wrong),
    ...[m.lead.given, m.lead.unitBooked, m.lead.there, m.lead.projectGone],
    ...[m.projects.sent, m.projects.removed, m.projects.draftsFull, m.projects.companyFirst, m.projects.dayFull, m.projects.fill.done, m.projects.admin.approved],
    ...[m.projects.units.saved, m.projects.units.removed, m.projects.units.added, m.projects.units.addedOne, m.projects.units.there, ...Object.values(m.projects.units.done).map((text) => `A-1204: ${text}`), ...Object.values(m.projects.units.wrong)],
    ...[m.find.savedToast, m.find.unsaved],
    ...[...Object.values(m.network.done), m.network.diary.made],
    ...[m.claims.done, m.claims.same],
    ...[m.sales.marked, m.sales.customers.given, m.sales.find.sent],
    ...[m.homeSetup.opened, m.enquiry.opened, m.enquiry.replySaved, m.enquiry.noteSaved, m.enquiry.visit.agreed, m.enquiry.visit.offDone, m.enquiry.visit.sent, ...Object.values(m.enquiry.wrong)],
    ...[...Object.values(m.agreement.done), m.agreement.help.copied, m.agreement.b2b.marks.done, m.brokerProfile.idCopied, m.agreement.help.stopped, ...Object.values(m.agreement.wrong)],
    ...[m.help.report.sent, m.help.need.openDone, m.help.need.closedDone, m.help.need.saved, m.help.friends.copied, m.help.rate.saved, ...Object.values(m.help.wrong)],
    ...[p, { ...p, ...p.rent }, { ...p, ...p.farm }].flatMap((t) => [ t.renew.done, t.soldDone, t.copied, t.priceDone, t.againDone, t.sentToast, t.draftKept, t.removed]),
    ...[p.ask.thanks, p.draftsFull, p.placesFull, p.dayFull, p.changedMeanwhile, p.notComplete, p.notOnRent, p.entryGone, ...Object.values(p.files.wrong)],
    ...[m.reviews.shown, m.reviews.refused, `Rameshbhai: ${m.common.wordNot}`],
    ...[m.news.isOn, m.news.isOff, m.news.blocked, m.news.failed],
    ...[m.pay.copied, m.pay.noCopy, m.pay.saved, m.paySet.paidToast, m.paySet.unpaidToast, m.paySet.testDone],
    ...[m.promote.form.sent, m.promote.removed, m.promote.back, ...Object.values(m.promote.err), m.promote.admin.saved, m.promote.admin.saidYes, m.promote.admin.saidNo],
    ...[m.support.someFailed, m.support.replySent, m.support.rated, ...Object.values(m.support.wrong)],
    ...[m.memberControl.added, m.memberControl.addedNoMail, m.memberControl.edited, m.deletions.ended, m.deletions.readyDone, m.deletions.readyNoMail].map((text) => `Rameshbhai: ${text}`),
    ...[m.deletions.taken, m.deletions.brought, m.deletions.ended],
    ...[m.care.saved, m.look.nothing, m.look.over, ...Object.values(m.memberHelp.done).map((text) => `Rameshbhai: ${text}`)],
    ...[m.listingHelp.saved, m.listingHelp.photosAdded, m.listingHelp.given, ...Object.values(m.checks.done), ...Object.values(m.listingHelp.steps).map((step) => step[2] ?? '')],
    ...[m.tickets.made, m.tickets.someFailed, m.tickets.sent, m.tickets.kept, m.tickets.saved, m.tickets.took, m.tickets.gaveBack, m.tickets.opened, m.tickets.sentOn, m.tickets.backDone, m.tickets.copied, m.tickets.copyFailed, m.tickets.merged, `Rameshbhai: ${m.tickets.gave}`, ...Object.values(m.tickets.wrong)],
    ...[...Object.values(m.complaints.done), m.complaints.whoDone, m.complaints.made, m.complaints.sentDone, ...Object.values(m.complaints.wrong)],
    ...[m.ticketAgreement.asked, m.ticketAgreement.allowed, m.ticketAgreement.refused],
    ...[m.helpContent.nowShown, m.helpContent.nowHidden, m.helpContent.ended, m.helpContent.full, m.helpContent.notTest],
    ...[m.myShop.badge.sent, m.myShop.badge.backDone],
    ...[m.rera.sent, m.rera.removed, m.rera.againDone, m.phones.approved, m.phones.refused, m.team.added],
    ...[m.demo.applied, m.demo.changed, m.demo.copied, m.demo.copyFail],
    ...[m.policyEdit.savedOnly, m.policyEdit.saved, m.policyEdit.removed, m.policyEdit.discarded, m.policyEdit.published, m.policyEdit.translated],
    ...[m.listings.approved, m.listings.rejected, m.listings.newOwnerDone, m.listings.reports.done, `${m.listings.manyDone} · ${m.listings.manySkipped}`],
    ...[m.switchPanel.filled, m.switchPanel.filledNone, m.switchPanel.emptied, m.switchPanel.on, m.switchPanel.off],
    `${m.admin.approvedMany} · ${m.admin.skippedMany}`,
    ...(['member.suspend', 'member.block', 'member.restore', 'member.reject'] as const).map((a) => `${m.admin.done[a]}: 48 · ${m.admin.skippedMany}`),
  ].map((t) => t.replace(/\{\w\}/g, '48'));
};

// Owner rule (26/12/2026): the black message at the bottom is ONE line, always. Each text fits at its normal size on a phone of 360px; the
// component makes one smaller only as a last safety net (a big text size, a font that renders wider).
test('the black message is one line at 360px and on a computer, in 3 languages', { tag: '@pr' }, async ({ page, context, baseURL }, info) => {
  if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 800 });
  const tooWide: string[] = [];
  for (const [locale, m] of Object.entries(MESSAGES)) {
    await context.addCookies([{ name: 'aangan_lang', value: locale, url: baseURL as string }]);
    await page.goto('/design');
    await page.getByRole('button', { name: m.design.showToast, exact: true }).click();
    const text = page.getByRole('status').getByText(m.design.toastText, { exact: true });
    await expect(text).toBeVisible();
    // Really one line, and a short one is not made smaller.
    expect(await text.evaluate((el) => [getComputedStyle(el).fontSize, (el.parentElement as HTMLElement).offsetHeight < 50])).toEqual(['14px', true]);
    const found = await text.evaluate(
      (el, texts) => {
        const pill = el.parentElement as HTMLElement;
        const cs = getComputedStyle(pill);
        const room = document.documentElement.clientWidth - 24 - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        const line = document.createElement('span');
        line.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${cs.font};letter-spacing:${cs.letterSpacing}`;
        document.body.append(line);
        const width = (t: string) => ((line.textContent = t), line.getBoundingClientRect().width);
        return texts.one.flatMap((t) => (width(t) > room * 0.96 ? [`${(width(t) / room).toFixed(2)} ${t}`] : [])).concat(texts.named.flatMap((t) => (width(t) > room * 0.7 ? [`${(width(t) / room).toFixed(2)} after a name: ${t}`] : [])));
      },
      { one: all(m), named: Object.values(m.admin.done).map((t) => `: ${t}`) },
    );
    tooWide.push(...found.map((t) => `${locale} ${t}`));
  }
  expect(tooWide).toEqual([]);
});
