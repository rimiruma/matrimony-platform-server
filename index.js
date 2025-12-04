const express = require('express');
const app = express();
const cors = require('cors');
const jwt = require('jsonwebtoken');
require('dotenv').config()
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY)
const port = process.env.PORT || 4000;

// middleware
app.use(cors());
app.use(express.json());


const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.2o3am.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    // await client.connect();



    // profile cards api
    const userCollection = client.db('MatrimonyDb').collection("users");
    const cartsCollection = client.db('MatrimonyDb').collection('carts');
    const biodataCollection = client.db('MatrimonyDb').collection('biodata');
    const successStoriesCollection = client.db('MatrimonyDb').collection('successStories');
    const favoritesCollection = client.db("MatrimonyDb").collection("favorites");
    const contactRequestsCollection = client.db('MatrimonyDb').collection('contactRequests')
    const paymentsCollection = client.db('MatrimonyDb').collection('payments');


    

    // verify token middlewares
    const verifyToken = (req, res, next) => {
      console.log('inside verify token', req.headers.authorization);
      if (!req.headers.authorization) {
        return res.status(401).send({ message: 'unauthorized access' })
      }
      const token = req.headers.authorization.split(' ')[1];
      jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
        if (err) {
          return res.status(401).send({ message: 'unauthorized access' })
        }
        req.decoded = decoded;
        next();
      })
    }

    // use verify admin after verifyToken
    const verifyAdmin = async (req, res, next) => {
      const email = req.decoded.email;
      const query = { email: email };
      const user = await userCollection.findOne(query);
      const isAdmin = user?.role === 'admin';
      if (!isAdmin) {
        return res.status(403).send({ message: 'forbidden access' });
      }
      next();
    }

    // users related api
    app.get('/users', verifyToken, verifyAdmin, async (req, res) => {
      console.log(req.headers);
      
      const result = await userCollection.find().toArray();
      res.send(result);
    })

    // jwt related api
    app.post('/jwt', async (req, res) => {
      const user = req.body;
      const token = jwt.sign(user, process.env.ACCESS_TOKEN_SECRET, { expiresIn: '1h' });
      res.send({ token });
    })

    app.post('/users', async (req, res) => {
      const user = req.body;
      // insert email if user does not exists
      const query = { email: user.email }
      const existingUser = await userCollection.findOne(query)
      if (existingUser) {
        return res.send({ message: 'user already exists', insertedId: null })
      }
      const result = await userCollection.insertOne(user);
      res.send(result);
    })

    app.get('/users/admin/:email', verifyToken, async(req, res) => {
      const email = req.params.email;
      if(email !== req.decoded.email) {
          return res.status(403).send({message: 'forbidden access'})
      }
      const query = {email: email};
      const user = await userCollection.findOne(query);
      let admin = false;
      if(user){
          admin = user?.role === 'admin';
      }
      res.send({ admin });
  })

    app.patch('/users/admin/:id', verifyToken, verifyAdmin, async (req, res) => {
      const id = req.params.id;
      const filter = { _id: new ObjectId(id) };
      const updatedDoc = {
        $set: {
          role: 'admin'
        }
      }
      const result = await userCollection.updateOne(filter, updatedDoc)
      res.send(result);
    });

    app.delete('/users/:id', verifyToken, verifyAdmin, async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) }
      const result = await userCollection.deleteOne(query);
      res.send(result);
    });

    app.get('/carts', async (req, res) => {
      const cursor = cartsCollection.find();
      const result = await cursor.toArray();
      res.send(result);
    });

    app.get('/biodatas', async (req, res) => {
      try {
        let { ageMin, ageMax, biodataType, permanentDivision } = req.query;
        let query = {};

        // Build filter query
        if (biodataType) {
          query.biodataType = biodataType;
        }

        if (permanentDivision) {
          query.permanentDivision = permanentDivision;
        }

        // Handle age range filtering
        if (ageMin || ageMax) {
          query.age = {};
          // Convert age strings to numbers for comparison
          if (ageMin) query.age.$gte = Number(ageMin);
          if (ageMax) query.age.$lte = Number(ageMax);
        }

        const biodatas = await biodataCollection.find(query).toArray();
        res.send(biodatas);
      } catch (error) {
        console.error(error);
        res.status(500).send({ message: "Failed to fetch biodatas", error });
      }
    });


    // Add new biodata
    app.post('/biodata', async (req, res) => {
      try {
        const biodata = req.body;
        const result = await biodataCollection.insertOne(biodata);
        res.status(201).send({
          success: true,
          insertedId: result.insertedId
        });
      } catch (error) {
        res.status(500).send({
          success: false,
          message: "Failed to create biodata"
        });
      }
    });

    // Get single biodata by ID
    app.get('/biodata/:id', async (req, res) => {
      try {
        const id = req.params.id;
        const query = { _id: new ObjectId(id) }
        const result = await biodataCollection.findOne(query);
        res.send(result);
      } catch (error) {
        res.status(500).send({
          success: false,
          message: "Failed to fetch biodata"
        });
      }
    });



    app.get('/biodatas-cart', async (req, res) => {
      try {
        let { ageMin, ageMax, biodataType, permanentDivision, limit } = req.query;
        let query = {};
        let options = {};

        if (biodataType) query.biodataType = biodataType;
        if (permanentDivision) query.permanentDivision = permanentDivision;

        if (ageMin || ageMax) {
          query.age = {};
          if (ageMin) query.age.$gte = Number(ageMin);
          if (ageMax) query.age.$lte = Number(ageMax);
        }

        // Convert limit to a number and default to 6
        options.limit = parseInt(limit) || 6;

        const biodatas = await biodataCollection.find(query, options).toArray();
        res.send(biodatas);
      } catch (error) {
        console.error(error);
        res.status(500).send({ message: "Failed to fetch biodatas", error });
      }
    });


    app.get('/success-stats', async (req, res) => {
      try {
        const totalGirls = await biodataCollection.countDocuments({ biodataType: "female" });
        const totalBoys = await biodataCollection.countDocuments({ biodataType: "male" });
        const totalMarriages = await cartsCollection.countDocuments({ status: "married" });

        res.send({
          totalGirls,
          totalBoys,
          totalMarriages
        });
      } catch (error) {
        res.status(500).send({
          success: false,
          message: "Failed to fetch success stats",
          error
        });
      }
    });


    app.get('/success-stories', async (req, res) => {
      try {
        const stories = await successStoriesCollection.find().toArray();
        res.send(stories);
      } catch (error) {
        res.status(500).send({
          success: false,
          message: "Failed to fetch success stories",
          error
        });
      }
    });


    app.post('/success-stories', async (req, res) => {
      try {
        const story = req.body;
        const result = await successStoriesCollection.insertOne(story);
        res.status(201).send({
          success: true,
          insertedId: result.insertedId
        });
      } catch (error) {
        res.status(500).send({
          success: false,
          message: "Failed to add success story",
          error
        });
      }
    });
    // Create Payment Intent API
    app.post("/create-payment-intent", async (req, res) => {
      try {
        const { price } = req.body; // Ensure frontend sends "price"
        console.log(price);

        const paymentIntent = await stripe.paymentIntents.create({
          amount: price * 100, // Convert to cents
          currency: "usd",
          payment_method_types: ["card"],
        });
        res.send({ clientSecret: paymentIntent.client_secret });
      } catch (error) {
        res.status(500).send({ error: error.message });
      }
    });
    // Save Payments in Database
    app.post("/payments", async (req, res) => {
      try {
        const { email, price, transactionId } = req.body;
        const result = await paymentsCollection.insertOne({
          email,
          price,
          transactionId,
          date: new Date(),
          status: "paid"
        });
        res.send(result);
      } catch (error) {
        res.status(500).send({ error: error.message });
      }
    });

    // Admin stats
    app.get('/admin-stats', verifyToken, verifyAdmin, async (req, res) => {
      try {
          const totalBiodata = await biodataCollection.estimatedDocumentCount();
          const maleBiodata = await biodataCollection.countDocuments({ biodataType: "male" });
          const femaleBiodata = await biodataCollection.countDocuments({ biodataType: "female" });
          const premiumBiodata = await biodataCollection.countDocuments({ isPremium: true });
  
          res.send({
              totalBiodata,
              maleBiodata,
              femaleBiodata,
              premiumBiodata
          });
      } catch (error) {
          res.status(500).send({
              message: "Failed to fetch admin stats",
              error
          });
      }
  });
  

    //   app.post('/api/favorites', async (req, res) => {
    //     try {
    //         const { biodataId } = req.body;
    //         const result = await favoritesCollection.insertOne({ biodataId });
    //         res.send({ success: true, insertedId: result.insertedId });
    //     } catch (error) {
    //         res.status(500).send({ success: false, message: "Error adding to favorites" });
    //     }
    // });

    //   app.post("/favorites/add", async (req, res) => {
    //     const { userId, bioId } = req.body;

    //     const existing = await favoritesCollection.findOne({ userId, bioId });
    //     if (existing) {
    //         return res.status(400).send({ message: "Already in favorites" });
    //     }

    //     const result = await favoritesCollection.insertOne({ userId, bioId });
    //     res.send(result);
    // });

    // app.get("/favorites/:userId", async (req, res) => {
    //   const userId = req.params.userId;

    //   const favorites = await favoritesCollection
    //       .find({ userId })
    //       .toArray();

    //   res.send(favorites);
    // });

    // app.delete("/favorites/remove/:id", async (req, res) => {
    //   const id = req.params.id;

    //   const result = await favoritesCollection.deleteOne({ _id: new ObjectId(id) });
    //   res.send(result);
    // });


    // app.post('/api/contact-requests', async (req, res) => {
    //   try {
    //       const { biodataId, email } = req.body;
    //       const result = await contactRequestsCollection.insertOne({ biodataId, email, status: "pending" });
    //       res.send({ success: true, insertedId: result.insertedId });
    //   } catch (error) {
    //       res.status(500).send({ success: false, message: "Error processing request" });
    //   }
    // });




    // Send a ping to confirm a successful connection
    // await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);


app.get('/', (req, res) => {
  res.send('Bangladeshi Matrimony')
})

app.listen(port, () => {
  console.log(`Bangladeshi Matrimony is sitting on port ${port}`);

})



