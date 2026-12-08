import React from 'react';

const FIELDS = [
  { name: 'name', label: 'Full name', type: 'text', autoComplete: 'name', required: true },
  { name: 'dateOfBirth', label: 'Date of birth', type: 'date', autoComplete: 'bday', required: true },
  { name: 'passportNo', label: 'Passport or ID number', type: 'text', autoComplete: 'off', required: true },
  { name: 'nationality', label: 'Nationality', type: 'text', autoComplete: 'country-name', required: true },
  { name: 'countryOfResidence', label: 'Country of residence', type: 'text', autoComplete: 'country-name', required: true },
  { name: 'phoneNo', label: 'Phone number', type: 'tel', autoComplete: 'tel', required: true },
  { name: 'address', label: 'Address', type: 'text', autoComplete: 'street-address', required: true },
  { name: 'occupation', label: 'Occupation', type: 'text', autoComplete: 'organization-title', required: true },
];

/**
 * Labels are real <label> elements now. Every field in this app used to rely on
 * a placeholder alone, which fails WCAG 1.3.1 and 3.3.2: the hint disappears as
 * soon as you type, and screen readers and speech-input software have nothing
 * reliable to announce.
 *
 * The date input is a plain type="date" rather than the previous trick of
 * switching type on focus, which produced an inconsistent control and a jarring
 * interaction.
 */
const PersonalInfoFieldset = ({ handleFormInput, formInputData, handleSubmit, handlePrevious, currentStep }) => {
  return (
    <fieldset style={{ display: currentStep[2] ? '' : 'none' }}>
      <legend className="fs-title">Personal information</legend>
      <p className="fs-subtitle">Check the details pre-filled from your document and correct anything wrong.</p>

      {FIELDS.map((field) => (
        <div className="mb-3" key={field.name}>
          <label className="form-label" htmlFor={`pi-${field.name}`}>
            {field.label}
          </label>
          <input
            id={`pi-${field.name}`}
            className="form-control"
            name={field.name}
            type={field.type}
            value={formInputData[field.name] || ''}
            onChange={handleFormInput}
            autoComplete={field.autoComplete}
            required={field.required}
          />
        </div>
      ))}

      <button type="button" className="previous action-button-previous" onClick={handlePrevious}>
        Previous
      </button>
      <button type="submit" className="submit action-button" onClick={handleSubmit}>
        Submit
      </button>
    </fieldset>
  );
};

export default PersonalInfoFieldset;
