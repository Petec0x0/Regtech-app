import React, { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import 'styles/customer-onboarding.css';
// VideoJs plugin
import videojs from 'video.js';
// eslint-disable-next-line
import RecordRTC from 'recordrtc';
// eslint-disable-next-line
import Record from 'videojs-record/dist/videojs.record.js';
import 'video.js/dist/video-js.min.css';
// The extra stylesheet for the plugin that includes 
// a custom font with additional icons
import 'videojs-record/dist/css/videojs.record.css';
import AlertMessage from 'components/AlertMessage';
import RecordVideoFieldset from 'components/RecordVideoFieldset';
import DocumentUploadFieldset from 'components/DocumentUploadFieldset';
import PersonalInfoFieldset from 'components/PersonalInfoFieldset';
import { dataFromImage } from 'utils/dataFromImage';
import * as faceapi from 'face-api.js';
import placeholderPng from 'images/placeholder.png';
import placeholderWebm from 'images/placeholder.webm';
import { api } from '../api';
import { ACCEPTED_DOCUMENT_TYPES } from 'components/DocumentUploadFieldset';

/**
 * face-api models are loaded once per session. Both the document handler and the
 * video handler used to call loadFromUri for all five networks independently,
 * re-downloading several megabytes on a shopper's phone partway through the form.
 */
let faceModelsReady = null;
const loadFaceModels = () => {
  if (!faceModelsReady) {
    faceModelsReady = Promise.all([
      faceapi.nets.ssdMobilenetv1.loadFromUri('/models'),
      faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
      faceapi.nets.faceLandmark68Net.loadFromUri('/models'),
      faceapi.nets.faceRecognitionNet.loadFromUri('/models'),
      faceapi.nets.faceExpressionNet.loadFromUri('/models'),
    ]);
  }
  return faceModelsReady;
};


const CustomerOnboarding = () => {
    // get customerLink Id from the url
    const { customerLink } = useParams();
    // reference to the video element
    const videoRef = useRef();
    const imageCanvasRef = useRef();
    const docImageRef = useRef();
    const isFirstRender = useRef(true);
    /**
     * create variable for face detection 
     * from both the uploaded document and recorded video
     */
    let vidFaceDetection = useRef();
    let docFaceDetection = useRef();

    //State for storing recorded video
    const [videoFile, setVideoFile] = useState(null);
    // creating states for organizing diffrent 
    // steps of the customer-oboarding form
    const [currentStep, setCurrentStep] = useState([1, 0, 0]);
    const [activeForms, setActiveForm] = useState([1]);
    // states for storing form data
    const [formInputData, setFormInputData] = useState({
        name: '', dateOfBirth: '', passportNo: '', nationality: '',
        countryOfResidence: '', phoneNo: '', address: '', occupation: ''
    });
    const [selectedDocument, setSelectedDocument] = useState(null);
    // States for checking the errors
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState(false);
    const [errorMsg, setErroMsg] = useState("");
    const [onboardingSuccess, setOnboardingSuccess] = useState(false);
    const [videoSource, setVideoSource] = useState(placeholderWebm);
    const [isDocProcessing, setIsDocProcessing] = useState(false);
    const [docProcessingMsg, setDocProcessingMsg] = useState({});
    const [isVidProcessing, setIsVidProcessing] = useState(false);
    const [vidProcessingMsg, setVidProcessingMsg] = useState({});
    const [faceComparePercentage, setFaceComparePercentage] = useState(0);
    const [thumbnailFile, setThumbnailFile] = useState(null);

    let options = {
        // video.js options
        controls: true,
        bigPlayButton: false,
        loop: false,
        fluid: true,
        width: 380,
        height: 240,
        plugins: {
            // videojs-record plugin options
            record: {
                audio: false,
                video: true,
                maxLength: 5,
                displayMilliseconds: true,
                debug: true
            }
        }
    };

    const extractFace = async (image, x, y, width, height) => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        // Get a screenshot from the video
        context?.drawImage(image, x, y, width, height, 0, 0, width, height);
        canvas.toBlob((blob) => {
            image.src = URL.createObjectURL(blob);
        }, "image/jpeg");
    };

    useEffect(() => {
        // Initialize the video plugin when the page is fully loaded
        let player = videojs('myVideo', options, function () {
            // print version information at startup
            const msg = 'Using video.js ' + videojs.VERSION +
                ' with videojs-record ' + videojs.getPluginVersion('record');
            videojs.log(msg);

            console.log("videojs-record is ready!");
        });

        player.on('finishRecord', async () => {
            setIsVidProcessing(true);
            setVidProcessingMsg({message: 'Processing...', category: 'primary'});
            // recordedData is a blob object containing the recorded data that
            // can be downloaded by the user, stored on server etc.
            console.log('finished recording: ', player.recordedData);
            setVideoFile(player.recordedData);
            // convert recorded video to image
            // videoRef.current.src = await URL.createObjectURL(player.recordedData);
            // videoRef.current?.load();
            // show save as dialog
            const videoToImageVid = document.createElement('video');
            videoToImageVid.src = URL.createObjectURL(player.recordedData);
            videoToImageVid.autoplay = true;
            /**
             * using setInterval for actively listening to when the 
             * readyState of the video changes by checking every one-second until it loads in.
             */
            var b = setInterval(async ()=>{
                console.log(videoToImageVid.readyState >= 3);
                if(videoToImageVid.readyState >= 3){
                    //This block of code is triggered when the video is loaded
                    const canvas = document.createElement("canvas");
                    // scale the canvas accordingly
                    canvas.width = await videoRef.current.videoWidth;
                    canvas.height = await videoRef.current.videoHeight;
                    // draw the video at that frame

                    await canvas.getContext('2d')
                        .drawImage(videoToImageVid, 0, 0, canvas.width, canvas.height);

                    // convert it to a usable data URL
                    imageCanvasRef.current.src = await canvas.toDataURL();
                    canvas.toBlob((blob) => {
                        setThumbnailFile(blob);
                    }, "image/jpeg");
                    
        
                    //stop checking every half second
                    clearInterval(b);
                    setVideoSource(URL.createObjectURL(player.recordedData));
                }                   
            },1000);

            
            //player.record().saveAs({'video': 'my-video-file-name.webm'});
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    useEffect(() => {
        // Prevent the function from executing on the first render
        if (isFirstRender.current) {
            isFirstRender.current = false; // toggle flag after first render/mounting
            return;
        }
        async function doFaceDetection() {
            await loadFaceModels();

            console.log(imageCanvasRef.current);
            vidFaceDetection.current = await faceapi.detectSingleFace(imageCanvasRef.current, new faceapi.TinyFaceDetectorOptions())
                .withFaceLandmarks().withFaceDescriptor();

            // If no face is detected, end the process and return a message
            if(!vidFaceDetection.current){
                setIsVidProcessing(false);
                setVidProcessingMsg({message: 'Face detection failed, try again', category: 'danger'});
                return;
            }

            console.log(vidFaceDetection.current);
            const { x, y, width, height } = vidFaceDetection.current.detection.box;
            extractFace(imageCanvasRef.current, x, y, width, height);

            if (docFaceDetection.current && vidFaceDetection.current) {
                setVidProcessingMsg({ message: 'Face detected, comparing faces…', category: 'primary' });
                // Using Euclidean distance to compare face descriptions
                const distance = faceapi.euclideanDistance(docFaceDetection.current.descriptor, vidFaceDetection.current.descriptor);
                const percentage = Math.round(100 - distance * 100);
                setIsVidProcessing(false);
                /**
                 * Wording matters here. This used to read "Validation: N%", which
                 * an applicant could reasonably take to mean the check had passed.
                 * It is a local, on-device preview only and has no bearing on the
                 * outcome; the reviewer sees the server-side verification state.
                 */
                setVidProcessingMsg({
                    message: `Face comparison on this device: ${percentage}%. This is a preview only — your submission is checked during review.`,
                    category: 'info',
                });
                setFaceComparePercentage(percentage);
            }
        }

        doFaceDetection();
    }, [videoSource])

    // A function for rearranging array elements used 
    // for keeping track of the current form (forget about how it works)
    const array_move = (arr, old_index, new_index) => {
        if (new_index >= arr.length) {
            var k = new_index - arr.length + 1;
            while (k--) {
                arr.push(undefined);
            }
        }
        arr.splice(new_index, 0, arr.splice(old_index, 1)[0]);
        return arr; // for testing
    };

    // Handle 'Next' button click for any of the forms
    const handleNext = () => {
        let index = currentStep.indexOf(1);
        const newStep = array_move(currentStep, index, ++index);
        setCurrentStep([...newStep]);
        activeForms.push(1);
        setActiveForm([...activeForms]);
    }
    // Handle 'Previous' button click for any of the forms
    const handlePrevious = () => {
        let index = currentStep.indexOf(1);
        const newStep = array_move(currentStep, index, --index);
        setCurrentStep([...newStep]);
        activeForms.pop();
        setActiveForm([...activeForms]);
    }

    const handleFormInput = (e) => {
        setFormInputData({
            ...formInputData,
            [e.target.name]: e.target.value
        })
    }

    const handleSelectDocument = async (e) => {
        setIsDocProcessing(true);
        setDocProcessingMsg({message: 'Extracting data from document, please wait.', category: 'primary'});
        // handle validations
        let file = e.target.files[0];
        setSelectedDocument(file);
        setSubmitted(false);
        /**
         * Update the form form fields based 
         * on data extracted from the uploaded document
         *  */
        const dataExtracts = await dataFromImage(file);
        if (dataExtracts) {
            setDocProcessingMsg({message: 'Data extracted!', category: 'primary'});
            console.log(dataExtracts);
            console.log('DONE!');
        }

        setFormInputData({
            ...formInputData,
            ...dataExtracts
        })
        // Get face from the uploaded document
        setDocProcessingMsg({message: 'Extracting face from the uploaded document!', category: 'primary'});
        // load Models
        await loadFaceModels();
        /**
         * convert selected document to object url and assign 
         * it to the image placeholder designated for it
         */
        docImageRef.current.src = URL.createObjectURL(file);
        /**
         * using face-api-js to find face description form 
         * the uploaded document
         */
        docFaceDetection.current = await faceapi.detectSingleFace(docImageRef.current, new faceapi.TinyFaceDetectorOptions())
            .withFaceLandmarks().withFaceDescriptor();

        // If no face is detected, end the process and return a message
        if(!docFaceDetection.current){
            setIsDocProcessing(false);
            setDocProcessingMsg({message: 'Face detection failed, try again', category: 'danger'});
            return;
        }
        console.log(docFaceDetection.current);
        const { x, y, width, height } = docFaceDetection.current.detection.box;
        extractFace(docImageRef.current, x, y, width, height);

        setDocProcessingMsg({message: 'Face extracted! Move to the next step', category: 'success'});
        setIsDocProcessing(false);

    }

    // Handling the form submission
    const handleSubmit = async (e) => {
        e.preventDefault();

        // `every` only blocks submission when *all* fields are blank, so a form
        // with seven empty fields and one letter in it used to pass this check.
        const missing = Object.entries(formInputData).filter(([, value]) => value === null || value === '');
        if (missing.length) {
            setErroMsg('Please complete every field in step 3');
            setError(true);
            return;
        }

        if (!selectedDocument) {
            setErroMsg('Please select a document in step 1');
            setError(true);
            return;
        }

        if (!ACCEPTED_DOCUMENT_TYPES.includes(selectedDocument.type)) {
            setErroMsg('Your document must be a JPEG, PNG or WebP image');
            setError(true);
            return;
        }

        if (!videoFile || !thumbnailFile) {
            setErroMsg('Please record a 5 second video in step 2');
            setError(true);
            return;
        }

        setError(false);
        setSubmitted(true);

        const formData = new FormData();
        formData.append('document', selectedDocument);
        formData.append('video', videoFile, videoFile.name || 'liveness.webm');
        formData.append('thumbnail', thumbnailFile, 'thumbnail.jpg');
        formData.append('linkId', customerLink);
        // Sent as a claim for audit purposes only. It is not, and cannot be, the
        // verification result — see services/faceVerification.js on the server.
        formData.append('clientMatchPercentage', String(faceComparePercentage));
        Object.entries(formInputData).forEach(([key, value]) => formData.append(key, value));

        try {
            await api.submitOnboarding(formData);
            setOnboardingSuccess(true);
        } catch (err) {
            setErroMsg(err.message || 'Submission failed, please try again');
            setError(true);
        } finally {
            setSubmitted(false);
        }
    }

    return (
        <div className="row d-flex justify-content-center">
            <div className="col-md-6 col-md-offset-3">
                <form id="msform" encType="multipart/form-data" style={{ display: onboardingSuccess ? 'none' : '' }}>
                    {
                        // show the alert message if there is an error
                        (error) ? (
                            <div className="alert alert-danger">
                                {errorMsg}
                            </div>
                        ) : ""
                    }

                    {
                        // show the progress bar if data is submited and being processed
                        (submitted) ? (
                            <div className="progress mb-4">
                                <div className="progress-bar progress-bar-striped progress-bar-animated"
                                    role="progressbar" aria-valuenow="100" aria-valuemin="0" aria-valuemax="100"
                                    style={{ width: "100%" }}>
                                </div>
                            </div>
                        ) : ""
                    }

                    {/* <!-- progressbar for the form stages --> */}
                    <ul id="progressbar">
                        <li className={activeForms[0] ? "active" : ""}>Document Upload</li>
                        <li className={activeForms[1] ? "active" : ""}>Record Video</li>
                        <li className={activeForms[2] ? "active" : ""}>Personal Info</li>
                    </ul>
                    {/* <!-- fieldsets --> */}

                    <DocumentUploadFieldset
                        isDocProcessing={isDocProcessing}
                        docProcessingMsg={docProcessingMsg}
                        handleSelectDocument={handleSelectDocument}
                        handleNext={handleNext}
                        currentStep={currentStep}
                    />

                    <RecordVideoFieldset
                        isVidProcessing={isVidProcessing}
                        vidProcessingMsg={vidProcessingMsg}
                        handlePrevious={handlePrevious}
                        handleNext={handleNext}
                        currentStep={currentStep}
                    />

                    <PersonalInfoFieldset
                        handleFormInput={handleFormInput}
                        formInputData={formInputData}
                        handleSubmit={handleSubmit}
                        handlePrevious={handlePrevious}
                        currentStep={currentStep}
                    />

                    <img style={{ visibility: 'hidden' }} id="documentToImagePlaceholder" ref={docImageRef} src={placeholderPng} alt="Document Placeholder" />
                    <img style={{ visibility: 'hidden' }} id="videoToImagePlaceholder" ref={imageCanvasRef} src={placeholderPng} alt="Canvas" />
                    <video style={{ visibility: 'hidden' }} ref={videoRef} key={videoSource} width="320" height="240" controls>
                        <source src={videoSource} type="video/mp4" />
                    </video>

                </form>
                {
                    // show a success alert message if onboardingSuccess
                    (onboardingSuccess) ? (
                        <AlertMessage
                            message="Thank you. Your documents have been submitted and are now under review."
                            category="success"
                        />
                    ) : ""
                }
            </div>
        </div>
    )
}

export default CustomerOnboarding;
