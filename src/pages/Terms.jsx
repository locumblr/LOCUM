import { useNavigate } from "react-router-dom";
import "./Legal.css";
import logo from "../assets/logo.png";

function Terms() {
  const navigate = useNavigate();

  return (
    <div className="legal-container">
      <div className="legal-header">
        <img src={logo} alt="LOCUM" className="legal-logo" onClick={() => navigate("/")} />
        <button className="back-btn" onClick={() => navigate(-1)}>← Back</button>
      </div>

      <div className="legal-content">
        <h1>Terms of Service</h1>
        <p className="last-updated">Last updated: December 2026</p>

        <section>
          <h2>1. About LOCUM</h2>
          <p>LOCUM ("the Platform", "we", "us") is an online marketplace that connects independent healthcare professionals, including doctors, nurses and technicians ("Professionals"), with healthcare facilities ("Hospitals") for temporary and locum duties. LOCUM is operated by AK Tech, a sole proprietorship based in Bengaluru, India.</p>
          <p>By registering on or using the Platform, you agree to be bound by these Terms of Service. If you do not agree, you must not use the Platform.</p>
        </section>

        <section>
          <h2>2. Nature of the Platform</h2>
          <p>LOCUM is a technology platform and marketplace only. We do not:</p>
          <ul>
            <li>Employ, contract, or engage any Professional listed on the Platform</li>
            <li>Act as a staffing agency, recruitment agency, or medical institution</li>
            <li>Guarantee the qualifications, credentials, or conduct of any Professional, even where we review documents they submit</li>
            <li>Supervise, direct, or control the services provided by any Professional</li>
            <li>Act as a principal, employer, or agent of any Hospital or Professional</li>
          </ul>
          <p>All engagements between Professionals and Hospitals are independent arrangements. LOCUM facilitates the connection between the parties.</p>
        </section>

        <section>
          <h2>3. Professional Responsibilities</h2>
          <p>By registering as a Professional on LOCUM, you confirm and agree that:</p>
          <ul>
            <li>You hold a valid and current registration with the relevant council or authority (for doctors, a State Medical Council or the National Medical Commission (NMC) of India)</li>
            <li>All qualifications, certifications, and documents you submit are genuine, accurate, and up to date</li>
            <li>You are solely responsible for maintaining your professional registration and complying with all applicable laws and regulations</li>
            <li>You will conduct yourself professionally and ethically during all duties</li>
            <li>You are solely and personally responsible for any clinical decisions, actions, omissions, errors, negligence, or misconduct during any duty</li>
            <li>You hold or will obtain adequate professional indemnity insurance before undertaking any duty</li>
            <li>You apply only for duties you intend and are able to attend</li>
            <li>Once you are booked on a duty, you are committed to attending and completing it (see sections 5 and 8)</li>
            <li>You will not misrepresent your identity, qualifications, or experience</li>
          </ul>
        </section>

        <section>
          <h2>4. Hospital Responsibilities</h2>
          <p>By registering as a Hospital on LOCUM, you confirm and agree that:</p>
          <ul>
            <li>You are a duly registered and licensed healthcare facility under applicable Indian law</li>
            <li>You are solely responsible for independently verifying the credentials, qualifications, registration, and fitness of any Professional before allowing them to work at your facility</li>
            <li>You are solely responsible for adequate supervision, induction, and orientation of any locum Professional at your facility</li>
            <li>You are solely responsible for patient care outcomes arising from duties performed at your facility</li>
            <li>You will comply with all applicable healthcare regulations, labour laws, and patient safety standards</li>
            <li>You will maintain adequate professional indemnity and public liability insurance at your facility</li>
            <li>You will pay the booked Professional, directly and on time, the remuneration shown to them on the Platform for the duty</li>
            <li>Your main hospital account is responsible for all platform fees, including for duties posted by your departments</li>
          </ul>
        </section>

        <section>
          <h2>5. How Bookings Work</h2>
          <ul>
            <li><strong>Posting:</strong> A Hospital (or one of its departments) posts a duty. Professionals whose credentials match can see the duty's area, date, time and remuneration. The Hospital's name is not shown until a Professional is booked.</li>
            <li><strong>Applying:</strong> Any number of matching Professionals may apply while the duty is open. A Professional may withdraw an application until they are booked.</li>
            <li><strong>Viewing applicants:</strong> Before paying, the Hospital sees only an anonymous summary of applicants. Once at least one Professional has applied, the Hospital may pay the platform fee (section 6) to see applicants' names, registration details and certificates.</li>
            <li><strong>Selecting more than 12 hours before the duty starts:</strong> the selection is a confirmed booking. The selected Professional must attend.</li>
            <li><strong>Selecting within 12 hours of the start:</strong> the selection is sent as a request that the Professional may accept or decline. The Hospital may send requests to more than one applicant; the first to accept is booked.</li>
            <li><strong>On booking:</strong> the Hospital's name and contact details are shared with the booked Professional, and the Professional's contact details with the Hospital. Other applicants are told that another Professional was booked.</li>
            <li><strong>Unfilled duties:</strong> a duty that has not been booked by its start time closes automatically and can no longer be booked.</li>
            <li><strong>No cancellation after booking:</strong> once a Professional is booked, neither the Hospital nor the Professional can cancel the duty through the Platform. A booked Professional who cannot attend must request cover (section 8). A Hospital may delete an open duty only before the platform fee is paid.</li>
          </ul>
        </section>

        <section>
          <h2>6. Platform Fee, GST and Refunds</h2>
          <ul>
            <li>Hospitals pay LOCUM a platform service fee for each duty in order to view and book applicants. The fee is shown to the Hospital when the duty is posted and again before payment, and is inclusive of GST.</li>
            <li>The fee is paid upfront online through our payment partner, Razorpay. LOCUM issues a GST tax invoice for every fee paid and emails it to the Hospital's registered email address. Hospitals may add their GSTIN to their profile to have it shown on future invoices.</li>
            <li>LOCUM does not charge Professionals any fee.</li>
            <li>Once paid, the fee is non-refundable, except as follows:
              <ul>
                <li><strong>Refund review:</strong> if none of the applicants is suitable, the Hospital may, before the duty starts, ask for a review, giving a reason for each applicant. LOCUM reviews the reasons against the applicants' credentials. If LOCUM finds a valid reason, the fee is refunded to the original payment method (usually within 5–7 working days) or added as LOCUM credit for a future duty. Requesting a review closes the duty. LOCUM's decision is final.</li>
                <li><strong>Payments that can't be used:</strong> a payment received for a duty that had already started, closed, or been paid for is refunded in full automatically.</li>
              </ul>
            </li>
            <li>If no Professional is booked by the time the duty starts, the duty closes and the fee is not refunded, unless a refund review is pending or approved.</li>
            <li>A credit note is issued for every refund or credit. LOCUM credit can only be used towards platform fees and cannot be withdrawn as cash. If credit covers only part of a fee, the rest is paid online; if that fee is later refunded, the part paid online goes back to the original payment method and the part paid from credit goes back as credit.</li>
            <li>LOCUM may change its fees with reasonable notice. Changes do not affect fees already paid.</li>
          </ul>
        </section>

        <section>
          <h2>7. Remuneration Between Hospitals and Professionals</h2>
          <p>The remuneration shown to a Professional for a duty is the amount the Hospital will pay that Professional. It is paid directly by the Hospital to the Professional, outside the Platform. LOCUM is not a party to this payment and is not responsible for delays, deductions or disputes regarding it.</p>
        </section>

        <section>
          <h2>8. Cover Requests</h2>
          <p>A booked Professional who is unable to attend may request cover through the Platform. However:</p>
          <ul>
            <li>The original Professional remains fully responsible for the duty until the Hospital confirms a replacement</li>
            <li>Failing to attend a booked duty without a confirmed replacement may lead to the Professional being flagged, suspended or permanently removed from the Platform</li>
            <li>LOCUM does not guarantee that cover will be found</li>
            <li>Repeated cover requests may result in account suspension</li>
          </ul>
        </section>

        <section>
          <h2>9. Reviews and Flags</h2>
          <p>After a duty ends, the Hospital may review the Professional's attendance and conduct (for example satisfactory, late, absent or unsatisfactory). A late, absent or unsatisfactory review flags the Professional's account, and Hospitals may see such flags when reviewing future applications. Hospitals must review honestly and fairly.</p>
        </section>

        <section>
          <h2>10. Account Suspension and Termination</h2>
          <p>LOCUM reserves the right to suspend, freeze, or permanently delete any account at any time, with or without notice, if:</p>
          <ul>
            <li>A user violates these Terms of Service</li>
            <li>A Professional fails to attend a booked duty, receives repeated negative reviews, or is flagged for misconduct</li>
            <li>A Hospital engages in unfair or abusive practices toward Professionals, including attempting to book Professionals outside the Platform to avoid platform fees</li>
            <li>LOCUM has reasonable grounds to believe fraudulent or illegal activity is occurring</li>
            <li>A user's credentials or information are found to be false or misleading</li>
          </ul>
        </section>

        <section>
          <h2>11. Limitation of Liability — IMPORTANT</h2>
          <p><strong>To the maximum extent permitted by applicable law, LOCUM, its operator, employees, agents, partners, and affiliates shall not be held responsible or liable for:</strong></p>
          <ul>
            <li>Any medical negligence, malpractice, errors, or omissions by any Professional during a duty</li>
            <li>Any patient harm, injury, death, or adverse medical outcome arising from any duty facilitated through the Platform</li>
            <li>Any untoward incident, accident, dispute, or harm occurring during or arising from any duty</li>
            <li>Any failure by a Professional to attend a booked duty</li>
            <li>Any failure by a Hospital to provide safe working conditions or to pay the agreed remuneration</li>
            <li>Any disputes between Professionals and Hospitals regarding payment, conduct, or duty performance</li>
            <li>Any fraudulent misrepresentation of credentials by any user of the Platform</li>
            <li>Any loss of income, professional reputation, or consequential damages suffered by any party</li>
          </ul>
          <p>LOCUM's total liability to a Hospital in connection with any duty is limited to the platform fee paid for that duty.</p>
          <p><strong>Each Professional and Hospital is individually, fully, and solely responsible for their own actions, conduct, and professional obligations. LOCUM's role is limited to providing the technology platform that facilitates introductions between parties.</strong></p>
        </section>

        <section>
          <h2>12. Indemnification</h2>
          <p>You agree to indemnify, defend, and hold harmless LOCUM, its operator, employees, and agents from and against any and all claims, liabilities, damages, losses, costs, and expenses (including legal fees) arising from:</p>
          <ul>
            <li>Your use of the Platform</li>
            <li>Your breach of these Terms</li>
            <li>Any services you provide or fail to provide</li>
            <li>Any third-party claims arising from your actions or omissions during any duty</li>
          </ul>
        </section>

        <section>
          <h2>13. Intellectual Property</h2>
          <p>All content, design, code, trademarks, and intellectual property on the Platform belong to LOCUM. You may not copy, reproduce, or use any part of the Platform without written permission.</p>
        </section>

        <section>
          <h2>14. Governing Law</h2>
          <p>These Terms are governed by the laws of India. Any disputes shall be subject to the exclusive jurisdiction of the courts of Bengaluru, Karnataka.</p>
        </section>

        <section>
          <h2>15. Changes to Terms</h2>
          <p>LOCUM reserves the right to update these Terms at any time. Continued use of the Platform after changes constitutes acceptance of the new Terms.</p>
        </section>

        <section>
          <h2>16. Contact</h2>
          <p>For any questions regarding these Terms, please contact us at: <strong>locum.blr@gmail.com</strong></p>
        </section>
      </div>
    </div>
  );
}

export default Terms;